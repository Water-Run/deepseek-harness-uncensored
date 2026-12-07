// A native text link: it opens its URL with the shell and keeps keyboard focus, hover and cursor feedback.
#pragma once
#include <windows.h>
#include <shellapi.h>
#include <gdiplus.h>
#include <cstring>
#include <memory>
#include <string>
#include "ui.h"

namespace link {

constexpr wchar_t kLinkClass[] = L"HarnessInstallerLink";
constexpr wchar_t kUrlProperty[] = L"HarnessInstaller.LinkUrl";
constexpr wchar_t kOpenedProperty[] = L"HarnessInstaller.LinkOpened";

struct State {
    // Declared first so the palette fonts are released before the scope shuts GDI+ down.
    ui::GdiplusScope gdiplus;
    std::wstring text;
    std::wstring url;
    ui::Palette palette;
    UINT dpi = 96;
    bool centered = false;
    bool hover = false;
    bool pressed = false;
    bool focus = false;
    HGLOBAL urlCopy = nullptr;
};

inline void Activate(HWND window, State* state) {
    SetPropW(window, kOpenedProperty, reinterpret_cast<HANDLE>(1));
    ShellExecuteW(nullptr, L"open", state->url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
}

inline void Paint(HWND window, State* state) {
    PAINTSTRUCT paint{};
    HDC dc = BeginPaint(window, &paint);
    {
        Gdiplus::Graphics graphics(dc);
        graphics.ScaleTransform(state->dpi / 96.0f, state->dpi / 96.0f);
        ui::Prepare(graphics);
        RECT client{};
        GetClientRect(window, &client);
        const ui::REAL width = static_cast<ui::REAL>(client.right) * 96.0f / state->dpi;
        const ui::REAL height = static_cast<ui::REAL>(client.bottom) * 96.0f / state->dpi;
        ui::Fonts fonts;
        const Gdiplus::StringAlignment alignment = state->centered ? Gdiplus::StringAlignmentCenter : Gdiplus::StringAlignmentNear;
        ui::DrawText(graphics, state->text, fonts.body, ui::RectF(0, 0, width, height), state->palette.link,
                     alignment, Gdiplus::StringAlignmentCenter);
        if (state->hover || state->focus) {
            Gdiplus::StringFormat format;
            format.SetAlignment(alignment);
            format.SetLineAlignment(Gdiplus::StringAlignmentCenter);
            Gdiplus::RectF measured;
            graphics.MeasureString(state->text.c_str(), -1, &fonts.body, ui::RectF(0, 0, width, height), &format, &measured);
            Gdiplus::Pen pen(Gdiplus::Color(state->palette.link), 1);
            const ui::REAL baseline = height / 2 + measured.Height * 0.36f;
            graphics.DrawLine(&pen, measured.X, baseline, measured.X + measured.Width, baseline);
        }
    }
    EndPaint(window, &paint);
}

inline LRESULT CALLBACK LinkProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* state = reinterpret_cast<State*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        state = static_cast<State*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(state));
        // The URL stays readable from the window after the page has been built. The property holds the
        // address of the text in this process, which another process reads with ReadProcessMemory; fixed
        // memory keeps that address stable for the window's lifetime.
        const size_t bytes = (state->url.size() + 1) * sizeof(wchar_t);
        state->urlCopy = GlobalAlloc(GMEM_FIXED, bytes);
        if (state->urlCopy) {
            if (void* target = GlobalLock(state->urlCopy)) {
                std::memcpy(target, state->url.c_str(), bytes);
                GlobalUnlock(state->urlCopy);
                SetPropW(window, kUrlProperty, target);
            } else {
                GlobalFree(state->urlCopy);
                state->urlCopy = nullptr;
            }
        }
        return 0;
    }
    if (!state) return DefWindowProcW(window, message, wparam, lparam);
    if (message == WM_ERASEBKGND) return 1;
    if (message == WM_PAINT) { Paint(window, state); return 0; }
    if (message == WM_MOUSEMOVE) {
        TRACKMOUSEEVENT tracking{sizeof(tracking), TME_LEAVE, window, 0};
        TrackMouseEvent(&tracking);
        if (!state->hover) { state->hover = true; InvalidateRect(window, nullptr, FALSE); }
        return 0;
    }
    if (message == WM_MOUSELEAVE) {
        state->hover = false;
        state->pressed = false;
        InvalidateRect(window, nullptr, FALSE);
        return 0;
    }
    if (message == WM_LBUTTONDOWN) {
        state->pressed = true;
        SetCapture(window);
        SetFocus(window);
        return 0;
    }
    if (message == WM_LBUTTONUP) {
        const bool activate = state->pressed && static_cast<short>(LOWORD(lparam)) >= 0 && static_cast<short>(HIWORD(lparam)) >= 0;
        state->pressed = false;
        if (GetCapture() == window) ReleaseCapture();
        if (activate) Activate(window, state);
        return 0;
    }
    if (message == WM_SETCURSOR) {
        SetCursor(LoadCursorW(nullptr, IDC_HAND));
        return TRUE;
    }
    if (message == WM_SETFOCUS || message == WM_KILLFOCUS) {
        state->focus = message == WM_SETFOCUS;
        InvalidateRect(window, nullptr, FALSE);
        return 0;
    }
    if (message == WM_GETDLGCODE) return DLGC_WANTALLKEYS | DLGC_WANTTAB;
    if ((message == WM_KEYDOWN && (wparam == VK_RETURN || wparam == VK_SPACE)) || message == BM_CLICK) {
        Activate(window, state);
        return 0;
    }
    if (message == WM_NCDESTROY) {
        RemovePropW(window, kUrlProperty);
        RemovePropW(window, kOpenedProperty);
        if (state->urlCopy) GlobalFree(state->urlCopy);
        delete state;
    }
    return DefWindowProcW(window, message, wparam, lparam);
}

/**
 * Create a link control.
 * @param parent - Page window that owns the link.
 * @param text - Visible label.
 * @param url - Address opened on activation.
 * @param x - Left edge in 96-DPI logical pixels.
 * @param y - Top edge in 96-DPI logical pixels.
 * @param width - Width in 96-DPI logical pixels.
 * @param height - Height in 96-DPI logical pixels.
 * @param dark - Whether the page uses the dark appearance.
 * @param dpi - DPI of the owning window.
 * @param centered - Whether the label is centered in its width.
 * @returns The link window, or null when it could not be created.
 */
inline HWND Create(HWND parent, LPCWSTR text, LPCWSTR url, int x, int y, int width, int height,
                   bool dark, UINT dpi, bool centered) {
    HINSTANCE module = GetModuleHandleW(nullptr);
    WNDCLASSW type = {};
    type.lpfnWndProc = LinkProc;
    type.hInstance = module;
    type.lpszClassName = kLinkClass;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    auto state = std::make_unique<State>();
    if (!state->gdiplus.Ready()) return nullptr;
    state->text = text ? text : L"";
    state->url = url ? url : L"";
    state->palette = ui::ResolvePalette(dark);
    state->dpi = dpi;
    state->centered = centered;
    HWND window = CreateWindowExW(0, kLinkClass, state->text.c_str(), WS_CHILD | WS_VISIBLE | WS_TABSTOP,
        MulDiv(x, dpi, 96), MulDiv(y, dpi, 96), MulDiv(width, dpi, 96), MulDiv(height, dpi, 96),
        parent, nullptr, module, state.get());
    if (!window) return nullptr;
    state.release();
    return window;
}

}  // namespace link

/**
 * Create a link control that opens its URL with the shell.
 * @param parent - Page window that owns the link.
 * @param text - Visible label.
 * @param url - Address opened on activation.
 * @param x - Left edge in 96-DPI logical pixels.
 * @param y - Top edge in 96-DPI logical pixels.
 * @param width - Width in 96-DPI logical pixels.
 * @param height - Height in 96-DPI logical pixels.
 * @param dark - Whether the page uses the dark appearance.
 * @param dpi - DPI of the owning window.
 * @param centered - Whether the label is centered in its width.
 * @returns The link window, or null when it could not be created.
 */
extern "C" __declspec(dllexport) HWND __cdecl InstallerCreateLink(HWND parent, LPCWSTR text, LPCWSTR url,
        int x, int y, int width, int height, BOOL dark, UINT dpi, BOOL centered) {
    return link::Create(parent, text, url, x, y, width, height, dark != FALSE, dpi, centered != FALSE);
}
