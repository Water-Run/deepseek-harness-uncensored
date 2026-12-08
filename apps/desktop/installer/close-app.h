// Close a running installation's application: ask its windows to end the session, then terminate it.
#pragma once
#include <windows.h>
#include <tlhelp32.h>
#include <gdiplus.h>
#include <algorithm>
#include <memory>
#include <string>
#include <vector>
#include "ui.h"

namespace close_app {

// The application runs its normal shutdown after a session-end request; termination is the last resort.
constexpr UINT kGracefulMs = 12000;
constexpr UINT kForceMs = 5000;
constexpr wchar_t kPromptClass[] = L"HarnessInstallerClosePrompt";

struct ProcessQuery {
    std::vector<DWORD> ids;
    bool failed = false;
};

// Match the affected executable by full path, not another user's or directory's same-named application.
inline ProcessQuery Find(LPCWSTR executable) {
    ProcessQuery query;
    WCHAR target[32768];
    const DWORD length = GetLongPathNameW(executable, target, ARRAYSIZE(target));
    LPCWSTR expected = length > 0 && length < ARRAYSIZE(target) ? target : executable;
    LPCWSTR filename = wcsrchr(expected, L'\\');
    filename = filename ? filename + 1 : expected;
    HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snapshot == INVALID_HANDLE_VALUE) {
        query.failed = true;
        return query;
    }
    PROCESSENTRY32W entry = {};
    entry.dwSize = sizeof(entry);
    BOOL present = Process32FirstW(snapshot, &entry);
    while (present) {
        if (_wcsicmp(entry.szExeFile, filename) == 0) {
            HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, entry.th32ProcessID);
            if (process) {
                WCHAR path[32768];
                DWORD count = ARRAYSIZE(path);
                if (QueryFullProcessImageNameW(process, 0, path, &count) && _wcsicmp(path, expected) == 0) {
                    query.ids.push_back(entry.th32ProcessID);
                }
                CloseHandle(process);
            }
        }
        present = Process32NextW(snapshot, &entry);
    }
    if (!present && GetLastError() != ERROR_NO_MORE_FILES) {
        query.ids.clear();
        query.failed = true;
    }
    CloseHandle(snapshot);
    return query;
}

struct SessionEndContext {
    const std::vector<DWORD>* ids;
    int notified;
};

// Windows session termination is the application's own shutdown path, including its data cleanup.
inline int RequestSessionEnd(const std::vector<DWORD>& ids) {
    SessionEndContext context{&ids, 0};
    EnumWindows([](HWND window, LPARAM data) -> BOOL {
        auto* context = reinterpret_cast<SessionEndContext*>(data);
        DWORD owner = 0;
        GetWindowThreadProcessId(window, &owner);
        if (std::find(context->ids->begin(), context->ids->end(), owner) != context->ids->end()) {
            PostMessageW(window, WM_ENDSESSION, TRUE, 0);
            ++context->notified;
        }
        return TRUE;
    }, reinterpret_cast<LPARAM>(&context));
    return context.notified;
}

inline void Terminate(const std::vector<DWORD>& ids) {
    for (const DWORD id : ids) {
        HANDLE process = OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, FALSE, id);
        if (!process) continue;
        TerminateProcess(process, 1);
        CloseHandle(process);
    }
}

constexpr int kWidth = 480;
constexpr int kHeight = 240;
constexpr int kPadding = 28;
// The heading and the detail each have room for a second line; longer product names and locales wrap.
constexpr int kHeadingTop = 24;
constexpr int kHeadingHeight = 56;
constexpr int kDetailTop = 88;
constexpr int kDetailHeight = 56;
constexpr int kBarTop = 152;
constexpr ui::REAL kButtonHeight = 40;
constexpr ui::REAL kCloseWidth = 176;
constexpr ui::REAL kCancelWidth = 104;
constexpr ui::REAL kButtonGap = 12;

enum Phase { Ask, Closing, Failed };

struct Prompt {
    // Declared first so the surface is released before the scope shuts GDI+ down.
    ui::GdiplusScope gdiplus;
    ui::Palette palette;
    UINT dpi = 96;
    std::wstring title, heading, detail, closeLabel, cancelLabel, closing, failed;
    std::wstring executable;
    int phase = Ask;
    int* outcome = nullptr;
    ULONGLONG started = 0;
    ULONGLONG forcedAt = 0;
    bool requested = false;
    bool forced = false;
    // Set once the window took ownership; a failed creation leaves the caller to release the prompt.
    bool owned = false;
    UINT hovered = 0;
    UINT pressed = 0;
    ui::Surface surface;
};

inline ui::RectF CloseButton() {
    return ui::RectF(kWidth - kPadding - kCloseWidth, kHeight - kPadding - kButtonHeight, kCloseWidth, kButtonHeight);
}

inline ui::RectF CancelButton() {
    return ui::RectF(kWidth - kPadding - kCloseWidth - kButtonGap - kCancelWidth,
                     kHeight - kPadding - kButtonHeight, kCancelWidth, kButtonHeight);
}

inline ui::ButtonState StateOf(const Prompt* prompt, UINT button) {
    if (prompt->phase == Closing) return ui::ButtonState::Disabled;
    if (prompt->pressed == button) return ui::ButtonState::Pressed;
    return prompt->hovered == button ? ui::ButtonState::Hover : ui::ButtonState::Rest;
}

// Button 1 cancels, button 2 closes the application; a failed attempt leaves only the cancel action.
inline UINT ButtonAt(const Prompt* prompt, LPARAM position) {
    const int x = static_cast<int>(static_cast<short>(LOWORD(position)) * 96.0 / prompt->dpi);
    const int y = static_cast<int>(static_cast<short>(HIWORD(position)) * 96.0 / prompt->dpi);
    if (prompt->phase == Ask && ui::Contains(CloseButton(), x, y)) return 2;
    if (prompt->phase == Ask && ui::Contains(CancelButton(), x, y)) return 1;
    if (prompt->phase == Failed && ui::Contains(CloseButton(), x, y)) return 1;
    return 0;
}

// The prompt is modal without disabling its owner: disabling the owner inside the click that opened the
// prompt cancels that control's own mouse state, and the control then ignores later clicks.
inline bool BlocksOwner(const MSG& message, HWND owner) {
    if (!owner || (message.hwnd != owner && !IsChild(owner, message.hwnd))) return false;
    switch (message.message) {
        case WM_MOUSEMOVE:
        case WM_LBUTTONDOWN: case WM_LBUTTONUP: case WM_LBUTTONDBLCLK:
        case WM_RBUTTONDOWN: case WM_RBUTTONUP: case WM_RBUTTONDBLCLK:
        case WM_MBUTTONDOWN: case WM_MBUTTONUP: case WM_MBUTTONDBLCLK:
        case WM_XBUTTONDOWN: case WM_XBUTTONUP: case WM_XBUTTONDBLCLK:
        case WM_MOUSEWHEEL: case WM_MOUSEHWHEEL:
        case WM_NCMOUSEMOVE:
        case WM_NCLBUTTONDOWN: case WM_NCLBUTTONUP: case WM_NCLBUTTONDBLCLK:
        case WM_NCRBUTTONDOWN: case WM_NCRBUTTONUP: case WM_NCRBUTTONDBLCLK:
        case WM_NCMBUTTONDOWN: case WM_NCMBUTTONUP: case WM_NCMBUTTONDBLCLK:
        case WM_NCXBUTTONDOWN: case WM_NCXBUTTONUP: case WM_NCXBUTTONDBLCLK:
        case WM_KEYDOWN: case WM_KEYUP: case WM_CHAR: case WM_DEADCHAR:
        case WM_SYSKEYDOWN: case WM_SYSKEYUP: case WM_SYSCHAR: case WM_SYSDEADCHAR:
        case WM_CONTEXTMENU:
            return true;
        default:
            return false;
    }
}

inline void Repaint(HWND window, UINT before, UINT after) {
    if (before == after) return;
    InvalidateRect(window, nullptr, FALSE);
}

inline void Paint(HWND window, Prompt* prompt) {
    PAINTSTRUCT paint = {};
    HDC dc = BeginPaint(window, &paint);
    {
        Gdiplus::Graphics graphics(prompt->surface.Target());
        graphics.ScaleTransform(prompt->dpi / 96.0f, prompt->dpi / 96.0f);
        ui::Prepare(graphics);
        const ui::Palette& palette = prompt->palette;
        ui::SolidBrush background(Gdiplus::Color(palette.background));
        graphics.FillRectangle(&background, 0, 0, kWidth, kHeight);
        ui::Fonts fonts;
        ui::DrawText(graphics, prompt->heading, fonts.title, ui::RectF(kPadding, kHeadingTop, kWidth - 2 * kPadding, kHeadingHeight), palette.ink);
        const std::wstring& detail = prompt->phase == Closing ? prompt->closing
            : prompt->phase == Failed ? prompt->failed : prompt->detail;
        ui::DrawText(graphics, detail, fonts.body, ui::RectF(kPadding, kDetailTop, kWidth - 2 * kPadding, kDetailHeight), palette.secondary);
        if (prompt->phase == Closing) {
            // The application decides how long its shutdown takes; a moving segment shows that the wait is live.
            const ui::REAL track = kWidth - 2 * kPadding;
            const ui::REAL segment = track * 0.3f;
            const double travel = static_cast<double>(GetTickCount64() - prompt->started) / 1400.0;
            const ui::REAL offset = static_cast<ui::REAL>(travel - std::floor(travel)) * (track + segment) - segment;
            ui::FillRoundRect(graphics, ui::RectF(kPadding, kBarTop, track, 4), 2, palette.track);
            const Gdiplus::GraphicsState state = graphics.Save();
            graphics.SetClip(ui::RectF(kPadding, kBarTop, track, 4), Gdiplus::CombineModeReplace);
            ui::FillRoundRect(graphics, ui::RectF(kPadding + offset, kBarTop, segment, 4), 2, palette.ink);
            graphics.Restore(state);
        }
        if (prompt->phase == Failed) {
            ui::PaintButton(graphics, palette, CloseButton(), 10, true, StateOf(prompt, 2), prompt->cancelLabel, fonts.button, true);
        } else {
            ui::PaintButton(graphics, palette, CancelButton(), 10, false, StateOf(prompt, 1), prompt->cancelLabel, fonts.button);
            ui::PaintButton(graphics, palette, CloseButton(), 10, true, StateOf(prompt, 2), prompt->closeLabel, fonts.button, prompt->phase == Ask);
        }
    }
    prompt->surface.Present(dc, paint.rcPaint);
    EndPaint(window, &paint);
}

inline LRESULT CALLBACK PromptProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* prompt = reinterpret_cast<Prompt*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        prompt = static_cast<Prompt*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(prompt));
        RECT client = {};
        GetClientRect(window, &client);
        if (!prompt->surface.Create(client.right, client.bottom)) return -1;
        return 0;
    }
    if (!prompt) return DefWindowProcW(window, message, wparam, lparam);
    if (message == WM_ERASEBKGND) return 1;
    if (message == WM_PAINT) {
        Paint(window, prompt);
        return 0;
    }
    if (message == WM_MOUSEMOVE) {
        TRACKMOUSEEVENT tracking{sizeof(tracking), TME_LEAVE, window, 0};
        TrackMouseEvent(&tracking);
        const UINT before = prompt->hovered;
        prompt->hovered = ButtonAt(prompt, lparam);
        Repaint(window, before, prompt->hovered);
        return 0;
    }
    if (message == WM_MOUSELEAVE) {
        const UINT before = prompt->hovered;
        prompt->hovered = 0;
        Repaint(window, before, prompt->hovered);
        return 0;
    }
    if (message == WM_LBUTTONDOWN) {
        const UINT button = ButtonAt(prompt, lparam);
        if (button) {
            prompt->pressed = button;
            SetCapture(window);
            InvalidateRect(window, nullptr, FALSE);
        } else if (prompt->phase != Closing) {
            ReleaseCapture();
            SendMessageW(window, WM_NCLBUTTONDOWN, HTCAPTION, 0);
        }
        return 0;
    }
    if (message == WM_LBUTTONUP) {
        const UINT button = ButtonAt(prompt, lparam);
        const UINT pressed = prompt->pressed;
        prompt->pressed = 0;
        if (GetCapture() == window) ReleaseCapture();
        InvalidateRect(window, nullptr, FALSE);
        if (button && button == pressed && prompt->phase != Closing) {
            if (button == 1) {
                *prompt->outcome = 0;
            } else {
                prompt->phase = Closing;
                prompt->started = GetTickCount64();
            }
        }
        return 0;
    }
    if (message == WM_KEYDOWN) {
        if (wparam == VK_ESCAPE && prompt->phase != Closing) *prompt->outcome = 0;
        if (wparam == VK_RETURN && prompt->phase == Ask) {
            prompt->phase = Closing;
            prompt->started = GetTickCount64();
        }
        return 0;
    }
    if (message == WM_CLOSE) {
        if (prompt->phase != Closing) *prompt->outcome = 0;
        return 0;
    }
    if (message == WM_NCDESTROY) {
        RemovePropW(window, L"HarnessInstaller.PromptPhase");
        if (prompt->owned) delete prompt;
    }
    return DefWindowProcW(window, message, wparam, lparam);
}

/** @returns 1 when the application has exited, 0 when the user cancelled or it could not be closed. */
inline int Run(HWND owner, LPCWSTR executable, LPCWSTR text, bool dark, UINT dpi) {
    const std::vector<std::wstring> fields = ui::SplitFields(text, 7);
    HINSTANCE module = GetModuleHandleW(nullptr);
    WNDCLASSW type = {};
    type.lpfnWndProc = PromptProc;
    type.hInstance = module;
    type.lpszClassName = kPromptClass;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    auto prompt = std::make_unique<Prompt>();
    if (!prompt->gdiplus.Ready()) return 0;
    prompt->palette = ui::ResolvePalette(dark);
    prompt->dpi = dpi;
    prompt->title = fields[0];
    prompt->heading = fields[1];
    prompt->detail = fields[2];
    prompt->closeLabel = fields[3];
    prompt->cancelLabel = fields[4];
    prompt->closing = fields[5];
    prompt->failed = fields[6];
    prompt->executable = executable;
    int outcome = -1;
    prompt->outcome = &outcome;
    const HWND focused = GetFocus();
    const int width = MulDiv(kWidth, dpi, 96), height = MulDiv(kHeight, dpi, 96);
    RECT ownerBounds = {};
    RECT workArea = {};
    if (!owner || !IsWindowVisible(owner) || !GetWindowRect(owner, &ownerBounds)) {
        SystemParametersInfoW(SPI_GETWORKAREA, 0, &workArea, 0);
        ownerBounds = workArea;
    }
    const int x = ownerBounds.left + (ownerBounds.right - ownerBounds.left - width) / 2;
    const int y = ownerBounds.top + (ownerBounds.bottom - ownerBounds.top - height) / 2;
    HWND window = CreateWindowExW(0, kPromptClass, prompt->title.c_str(), WS_POPUP, x, y, width, height,
                                  owner, nullptr, module, prompt.get());
    if (!window) return 0;
    // The window owns the prompt from here; WM_NCDESTROY releases it.
    Prompt* state = prompt.release();
    state->owned = true;
    // The subclass has to remove the caption before the frame change recalculates the client area.
    if (!SetWindowSubclass(window, ui::FrameProc, 1, 0) || FAILED(ui::ApplyDwmFrame(window))) {
        DestroyWindow(window);
        return 0;
    }
    SetPropW(window, L"HarnessInstaller.PromptPhase", reinterpret_cast<HANDLE>(static_cast<INT_PTR>(Ask)));
    ShowWindow(window, SW_SHOW);
    SetForegroundWindow(window);
    for (;;) {
        if (outcome >= 0 || !IsWindow(window)) break;
        if (state->phase == Closing) {
            const ULONGLONG now = GetTickCount64();
            const ProcessQuery query = Find(executable);
            SetPropW(window, L"HarnessInstaller.PromptPhase", reinterpret_cast<HANDLE>(static_cast<INT_PTR>(state->phase)));
            if (query.failed) {
                state->phase = Failed;
            } else if (query.ids.empty()) {
                outcome = 1;
                break;
            } else if (!state->requested) {
                RequestSessionEnd(query.ids);
                state->requested = true;
            } else if (!state->forced && now - state->started >= kGracefulMs) {
                Terminate(query.ids);
                state->forced = true;
                state->forcedAt = now;
            } else if (state->forced && now - state->forcedAt >= kForceMs) {
                state->phase = Failed;
            }
            InvalidateRect(window, nullptr, FALSE);
        }
        MsgWaitForMultipleObjectsEx(0, nullptr, 16, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
        MSG message;
        while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            if (message.message == WM_QUIT) {
                PostQuitMessage(static_cast<int>(message.wParam));
                outcome = 0;
                break;
            }
            if (BlocksOwner(message, owner)) continue;
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
    const int result = outcome == 1 ? 1 : 0;
    if (IsWindow(window)) DestroyWindow(window);
    if (owner && IsWindow(owner)) {
        // Destroying the prompt leaves the thread without an active window; hand activation back.
        SetActiveWindow(owner);
        SetForegroundWindow(owner);
        if (focused && IsWindow(focused)) SetFocus(focused);
    }
    return result;
}

}  // namespace close_app

/**
 * Ask the application's windows to end their session.
 * @param executable - Full path of the installed application.
 * @returns The number of windows notified, or -1 when the process list cannot be read.
 */
extern "C" __declspec(dllexport) int __cdecl InstallerRequestCloseApp(LPCWSTR executable) {
    const close_app::ProcessQuery query = close_app::Find(executable);
    if (query.failed) return -1;
    return close_app::RequestSessionEnd(query.ids);
}

/**
 * Terminate the application and wait for its processes to exit.
 * @param executable - Full path of the installed application.
 * @param timeoutMs - How long to wait for the processes to disappear.
 * @returns 1 when no process remains, 0 when one is still running, and -1 when the process list cannot be read.
 */
extern "C" __declspec(dllexport) int __cdecl InstallerTerminateApp(LPCWSTR executable, UINT timeoutMs) {
    const close_app::ProcessQuery query = close_app::Find(executable);
    if (query.failed) return -1;
    if (query.ids.empty()) return 1;
    close_app::Terminate(query.ids);
    const ULONGLONG started = GetTickCount64();
    for (;;) {
        const close_app::ProcessQuery remaining = close_app::Find(executable);
        if (remaining.failed) return -1;
        if (remaining.ids.empty()) return 1;
        if (GetTickCount64() - started >= timeoutMs) return 0;
        Sleep(50);
    }
}

/**
 * Ask the user to close the running application and close it on confirmation.
 * @param owner - Window that owns the prompt; a hidden owner centers the prompt on the work area.
 * @param executable - Full path of the installed application.
 * @param text - Line-feed separated fields: title, heading, detail, close label, cancel label, closing text, failure text.
 * @param dark - Whether the prompt uses the dark appearance.
 * @param dpi - DPI of the owning window.
 * @returns 1 when the application has exited, 0 when the user cancelled or it could not be closed.
 */
extern "C" __declspec(dllexport) int __cdecl InstallerPromptCloseApp(HWND owner, LPCWSTR executable, LPCWSTR text, BOOL dark, UINT dpi) {
    return close_app::Run(owner, executable, text, dark != FALSE, dpi);
}
