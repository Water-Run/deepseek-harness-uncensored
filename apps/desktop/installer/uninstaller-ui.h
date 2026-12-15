// The uninstaller pages: confirm, progress and finish share one identity header in the style of the in-app about page.
#pragma once
#include <windows.h>
#include <gdiplus.h>
#include <memory>
#include <string>
#include "ui.h"
#include "link.h"
#include "uninstall-progress.h"

namespace uninstaller {

// uninstall.nsh sizes the uninstaller window to these logical pixels.
constexpr int kWidth = 540;
constexpr int kHeight = 432;
constexpr int kHeaderHeight = 200;
constexpr int kPadding = 32;
constexpr ui::REAL kButtonHeight = 40;
constexpr ui::REAL kPrimaryWidth = 120;
constexpr ui::REAL kSecondaryWidth = 96;
constexpr ui::REAL kButtonGap = 12;
constexpr ui::REAL kWhaleWidth = 40;
// Native viewBox of the fish logo: 23.16 by 17.04 user units.
constexpr ui::REAL kWhaleHeight = kWhaleWidth * 17.04f / 23.16f;
constexpr wchar_t kPageClass[] = L"HarnessUninstallerPage";
constexpr wchar_t kCompletedProperty[] = L"HarnessUninstaller.CompletedPercent";

enum class Mode { Confirm, Progress, Finish };

struct Page {
    // Declared first so every GDI+ member below is released before the scope shuts GDI+ down.
    ui::GdiplusScope gdiplus;
    ui::Fonts fonts;
    Mode mode = Mode::Confirm;
    ui::Palette palette;
    UINT dpi = 96;
    std::wstring edition, product, versionLabel, version;
    std::wstring title, body, primary, secondary, status;
    std::wstring repositoryLabel, repositoryUrl;
    std::wstring whalePath;
    UninstallProgress progress{GetTickCount64()};
    int* outcome = nullptr;
    bool watchParent = false;
    UINT hovered = 0;
    UINT pressed = 0;
    UINT hoveredCaption = 0;
    UINT pressedCaption = 0;
    HWND link = nullptr;
    std::unique_ptr<Gdiplus::Bitmap> whale;
    ui::Surface surface;
};

inline ui::RectF PrimaryButton() {
    return ui::RectF(kWidth - kPadding - kPrimaryWidth, kHeight - 24 - kButtonHeight, kPrimaryWidth, kButtonHeight);
}

inline ui::RectF SecondaryButton() {
    return ui::RectF(kWidth - kPadding - kPrimaryWidth - kButtonGap - kSecondaryWidth,
                     kHeight - 24 - kButtonHeight, kSecondaryWidth, kButtonHeight);
}

inline ui::ButtonState StateOf(const Page* page, UINT button) {
    if (page->pressed == button) return ui::ButtonState::Pressed;
    return page->hovered == button ? ui::ButtonState::Hover : ui::ButtonState::Rest;
}

inline void PaintHeader(Gdiplus::Graphics& graphics, const Page* page, ui::Fonts& fonts) {
    const ui::Palette& palette = page->palette;
    // Use the same typographic origin for both product lines and the version row.
    Gdiplus::LinearGradientBrush metal(ui::RectF(0, 0, kWidth, kHeaderHeight),
        Gdiplus::Color(0xff111317), Gdiplus::Color(0xff0b0c0f), 24.f);
    const Gdiplus::Color stops[] = {
        Gdiplus::Color(0xff101216), Gdiplus::Color(0xff181a1f), Gdiplus::Color(0xff0b0c0f),
        Gdiplus::Color(0xff2c3037), Gdiplus::Color(0xff16191d), Gdiplus::Color(0xff0d0f12),
    };
    const float points[] = {0.f, .18f, .48f, .76f, .88f, 1.f};
    metal.SetInterpolationColors(stops, points, 6);
    graphics.FillRectangle(&metal, 0, 0, kWidth, kHeaderHeight);
    if (page->whale) {
        Gdiplus::ImageAttributes attributes;
        attributes.SetWrapMode(Gdiplus::WrapModeTileFlipXY);
        graphics.DrawImage(page->whale.get(), ui::RectF(kPadding, 24, kWhaleWidth, kWhaleHeight),
                           0, 0, static_cast<ui::REAL>(page->whale->GetWidth()), static_cast<ui::REAL>(page->whale->GetHeight()),
                           Gdiplus::UnitPixel, &attributes);
    }
    ui::DrawSpacedText(graphics, page->edition, fonts.label, kPadding + kWhaleWidth + 12,
                       24 + (kWhaleHeight - 16) / 2, 2.2f, palette.panelInk);
    Gdiplus::StringFormat type(Gdiplus::StringFormat::GenericTypographic());
    type.SetFormatFlags(Gdiplus::StringFormatFlagsNoWrap);
    type.SetTrimming(Gdiplus::StringTrimmingEllipsisCharacter);
    Gdiplus::Font headline(&fonts.family, 25, Gdiplus::FontStyleBold, Gdiplus::UnitPixel);
    Gdiplus::SolidBrush white(Gdiplus::Color(palette.panelInk));
    Gdiplus::SolidBrush silver(Gdiplus::Color(0xffc2c7ce));
    const auto split = page->product.rfind(L' ');
    const std::wstring first = page->product.substr(0, split);
    const std::wstring second = split == std::wstring::npos ? L"" : page->product.substr(split + 1);
    const ui::REAL width = kWidth - 2 * kPadding;
    graphics.DrawString(first.c_str(), -1, &headline, ui::RectF(kPadding - 2, 67, width, 38), &type, &white);
    graphics.DrawString(second.c_str(), -1, &headline, ui::RectF(kPadding - 2, 98, width, 38), &type, &white);
    ui::RectF bounds;
    graphics.MeasureString(page->versionLabel.c_str(), -1, &fonts.body, Gdiplus::PointF(0, 0), &type, &bounds);
    graphics.DrawString(page->versionLabel.c_str(), -1, &fonts.body, ui::RectF(kPadding, 151, width, 30), &type, &silver);
    const auto versionX = kPadding + bounds.Width + 12;
    graphics.DrawString(page->version.c_str(), -1, &fonts.heading,
                        ui::RectF(versionX, 149, kWidth - versionX - kPadding, 32), &type, &white);
}

inline void PaintPage(HWND window, Page* page) {
    PAINTSTRUCT paint = {};
    HDC dc = BeginPaint(window, &paint);
    {
        Gdiplus::Graphics graphics(page->surface.Target());
        graphics.ScaleTransform(page->dpi / 96.0f, page->dpi / 96.0f);
        ui::Prepare(graphics);
        graphics.SetInterpolationMode(Gdiplus::InterpolationModeHighQualityBicubic);
        ui::Fonts& fonts = page->fonts;
        const ui::Palette& palette = page->palette;
        ui::SolidBrush background(Gdiplus::Color(palette.background));
        graphics.FillRectangle(&background, 0, 0, kWidth, kHeight);
        PaintHeader(graphics, page, fonts);
        const ui::REAL content = kWidth - 2 * kPadding;
        if (page->mode == Mode::Progress) {
            ui::DrawText(graphics, page->title, fonts.heading, ui::RectF(kPadding, kHeaderHeight + 36, content, 26), palette.ink);
            ui::PaintBar(graphics, ui::RectF(kPadding, kHeaderHeight + 96, content, 6), palette.track, palette.ink,
                         page->progress.value / 100.0);
            wchar_t caption[160] = {};
            wsprintfW(caption, page->status.c_str(), static_cast<int>(page->progress.value));
            SetWindowTextW(window, caption);
            ui::DrawText(graphics, caption, fonts.body, ui::RectF(kPadding, kHeaderHeight + 116, content, 22), palette.secondary);
        } else {
            ui::DrawText(graphics, page->title, page->mode == Mode::Finish ? fonts.title : fonts.heading,
                         ui::RectF(kPadding - 3, kHeaderHeight + 25, content + 3, 32), palette.ink);
            ui::DrawText(graphics, page->body, fonts.body, ui::RectF(kPadding - 2, kHeaderHeight + 67, content + 2, 74), palette.secondary);
            if (page->mode == Mode::Confirm) {
                ui::PaintButton(graphics, palette, SecondaryButton(), 10, false, StateOf(page, 2), page->secondary, fonts.button);
            }
            ui::PaintButton(graphics, palette, PrimaryButton(), 10, true, StateOf(page, 1), page->primary, fonts.button, true);
        }
        ui::PaintCaptionButtons(graphics, palette, kWidth, 0, palette.panelInk, page->hoveredCaption, page->pressedCaption);
    }
    page->surface.Present(dc, paint.rcPaint);
    EndPaint(window, &paint);
}

// The stock uninstall page is created after the progress page; it never becomes visible under it.
constexpr UINT_PTR kWatchId = 2;

inline void HideStockPages(HWND window) {
    HWND parent = GetParent(window);
    if (!parent) return;
    for (HWND child = FindWindowExW(parent, nullptr, L"#32770", nullptr); child;
         child = FindWindowExW(parent, child, L"#32770", nullptr)) {
        if (!IsWindowVisible(child)) continue;
        ui::KeepPageHidden(child);
        ShowWindow(child, SW_HIDE);
    }
    SetWindowPos(window, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
}

inline LRESULT CALLBACK StockPageProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam, UINT_PTR id, DWORD_PTR) {
    if (message == WM_PARENTNOTIFY && LOWORD(wparam) == WM_CREATE) {
        HWND child = reinterpret_cast<HWND>(lparam);
        WCHAR name[32] = {};
        if (child && GetClassNameW(child, name, ARRAYSIZE(name)) > 0 && lstrcmpW(name, L"#32770") == 0) {
            ui::KeepPageHidden(child);
            ShowWindow(child, SW_HIDE);
        }
    }
    if (message == WM_NCDESTROY) RemoveWindowSubclass(window, StockPageProc, id);
    return DefSubclassProc(window, message, wparam, lparam);
}

// Button 1 is the primary action and button 2 cancels.
inline UINT ButtonAt(const Page* page, LPARAM position) {
    const int x = static_cast<int>(static_cast<short>(LOWORD(position)) * 96.0 / page->dpi);
    const int y = static_cast<int>(static_cast<short>(HIWORD(position)) * 96.0 / page->dpi);
    if (page->mode != Mode::Progress) {
        if (ui::Contains(PrimaryButton(), x, y)) return 1;
        if (page->mode == Mode::Confirm && ui::Contains(SecondaryButton(), x, y)) return 2;
    }
    return 0;
}

inline void Activate(Page* page, UINT button) {
    if (page->mode == Mode::Confirm) {
        *page->outcome = button == 1 ? 1 : 0;
    } else if (page->mode == Mode::Finish && button == 1) {
        *page->outcome = 0;
    }
}

inline LRESULT CALLBACK PageProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* page = reinterpret_cast<Page*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        page = static_cast<Page*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(page));
        RECT client = {};
        GetClientRect(window, &client);
        if (!page->surface.Create(client.right, client.bottom)) return -1;
        if (!page->whalePath.empty()) {
            page->whale.reset(Gdiplus::Bitmap::FromFile(page->whalePath.c_str()));
            if (page->whale && page->whale->GetLastStatus() != Gdiplus::Ok) page->whale.reset();
        }
        SetWindowTextW(window, page->title.c_str());
        if (page->mode == Mode::Finish && !page->repositoryLabel.empty()) {
            page->link = link::Create(window, page->repositoryLabel.c_str(), page->repositoryUrl.c_str(),
                                      kPadding - 2, kHeight - 56, 185, 24,
                                      page->palette.dark, page->dpi, false);
        }
        if (page->mode == Mode::Progress) SetTimer(window, 1, 16, nullptr);
        return 0;
    }
    if (!page) return DefWindowProcW(window, message, wparam, lparam);
    if (message == WM_ERASEBKGND) return 1;
    if (message == WM_PAINT) {
        PaintPage(window, page);
        return 0;
    }
    if (message == WM_TIMER && page->mode == Mode::Progress) {
        page->progress.Advance(GetTickCount64());
        HideStockPages(window);
        InvalidateRect(window, nullptr, FALSE);
        return 0;
    }
    if (message == WM_MOUSEMOVE) {
        TRACKMOUSEEVENT tracking{sizeof(tracking), TME_LEAVE, window, 0};
        TrackMouseEvent(&tracking);
        const UINT button = ButtonAt(page, lparam);
        const UINT caption = ui::CaptionCommand(kWidth, page->dpi, lparam);
        if (button != page->hovered || caption != page->hoveredCaption) {
            page->hovered = button;
            page->hoveredCaption = caption;
            InvalidateRect(window, nullptr, FALSE);
        }
        return 0;
    }
    if (message == WM_MOUSELEAVE) {
        page->hovered = 0;
        page->hoveredCaption = 0;
        InvalidateRect(window, nullptr, FALSE);
        return 0;
    }
    if (message == WM_LBUTTONDOWN) {
        const UINT caption = ui::CaptionCommand(kWidth, page->dpi, lparam);
        const UINT button = ButtonAt(page, lparam);
        if (caption) {
            page->pressedCaption = caption;
            page->hoveredCaption = caption;
            SetCapture(window);
            InvalidateRect(window, nullptr, FALSE);
        } else if (button) {
            page->pressed = button;
            SetCapture(window);
            InvalidateRect(window, nullptr, FALSE);
        } else if (static_cast<short>(HIWORD(lparam)) < MulDiv(kHeaderHeight, page->dpi, 96)) {
            HWND parent = GetParent(window);
            ReleaseCapture();
            SendMessageW(parent, WM_NCLBUTTONDOWN, HTCAPTION, 0);
        }
        return 0;
    }
    if (message == WM_LBUTTONUP) {
        const UINT caption = ui::CaptionCommand(kWidth, page->dpi, lparam);
        const UINT button = ButtonAt(page, lparam);
        const UINT pressedCaption = page->pressedCaption;
        const UINT pressed = page->pressed;
        page->pressedCaption = 0;
        page->pressed = 0;
        if (GetCapture() == window) ReleaseCapture();
        InvalidateRect(window, nullptr, FALSE);
        if (pressedCaption && pressedCaption == caption) {
            if (caption == SC_MINIMIZE) {
                ShowWindow(GetParent(window), SW_MINIMIZE);
            } else if (page->mode != Mode::Progress) {
                *page->outcome = 0;
            }
        } else if (pressed && pressed == button) {
            Activate(page, button);
        }
        return 0;
    }
    if (message == WM_KEYDOWN) {
        if (page->mode == Mode::Progress) return 0;
        if (wparam == VK_RETURN) Activate(page, 1);
        if (wparam == VK_ESCAPE) *page->outcome = 0;
        return 0;
    }
    if (message == WM_NCDESTROY) {
        KillTimer(window, 1);
        HWND parent = GetParent(window);
        if (page->watchParent && IsWindow(parent)) RemoveWindowSubclass(parent, StockPageProc, kWatchId);
        RemovePropW(window, kCompletedProperty);
        delete page;
    }
    return DefWindowProcW(window, message, wparam, lparam);
}

/** @returns The page window, or null when the page could not be created. */
inline HWND CreatePageWindow(HWND parent, Page* page) {
    HINSTANCE module = GetModuleHandleW(nullptr);
    WNDCLASSW type = {};
    type.lpfnWndProc = PageProc;
    type.hInstance = module;
    type.lpszClassName = kPageClass;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    RECT client = {};
    GetClientRect(parent, &client);
    return CreateWindowExW(0, kPageClass, L"", WS_CHILD | WS_VISIBLE, 0, 0, client.right, client.bottom,
                           parent, nullptr, module, page);
}

inline std::unique_ptr<Page> CreatePage(Mode mode, LPCWSTR text, size_t count, LPCWSTR whale, bool dark, UINT dpi, int* outcome) {
    const std::vector<std::wstring> fields = ui::SplitFields(text, count);
    auto page = std::make_unique<Page>();
    if (!page->gdiplus.Ready()) return nullptr;
    page->mode = mode;
    page->palette = ui::ResolvePalette(dark);
    page->dpi = dpi;
    page->edition = fields[0];
    page->product = fields[1];
    page->versionLabel = fields[2];
    page->version = fields[3];
    page->title = fields[4];
    page->whalePath = whale ? whale : L"";
    page->outcome = outcome;
    if (mode == Mode::Progress) {
        page->status = fields[5];
    } else {
        page->body = fields[5];
        if (mode == Mode::Confirm) {
            page->primary = fields[6];
            page->secondary = fields[7];
        } else {
            page->repositoryLabel = fields[6];
            page->repositoryUrl = fields[7];
            page->primary = fields[8];
        }
    }
    return page;
}

/** @returns The page outcome, or -1 when the page could not be shown. */
inline int Run(HWND parent, std::unique_ptr<Page> page, int* outcome) {
    HWND window = CreatePageWindow(parent, page.get());
    if (!window) return -1;
    // The window owns the page from here; WM_NCDESTROY releases it.
    page.release();
    for (;;) {
        if (*outcome >= 0 || !IsWindow(window)) break;
        MsgWaitForMultipleObjectsEx(0, nullptr, 16, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
        MSG message;
        while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            if (message.message == WM_QUIT) {
                PostQuitMessage(static_cast<int>(message.wParam));
                *outcome = 0;
                break;
            }
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
    if (IsWindow(window)) DestroyWindow(window);
    return *outcome;
}

}  // namespace uninstaller

/**
 * Ask the user to confirm the uninstall.
 * @param parent - Uninstaller window that owns the page.
 * @param text - Line-feed separated fields: edition, product, version label, version, title, body, primary label, cancel label.
 * @param whale - File path of the white whale glyph.
 * @param dark - Whether the page uses the dark appearance.
 * @param dpi - DPI of the owning window.
 * @returns 1 when the user confirmed, 0 when the user cancelled, and -1 when the page could not be shown.
 */
extern "C" __declspec(dllexport) int __cdecl UninstallerConfirm(HWND parent, LPCWSTR text, LPCWSTR whale, BOOL dark, UINT dpi) {
    int outcome = -1;
    std::unique_ptr<uninstaller::Page> page = uninstaller::CreatePage(uninstaller::Mode::Confirm, text, 8, whale, dark != FALSE, dpi, &outcome);
    if (!page) return -1;
    const int result = uninstaller::Run(parent, std::move(page), &outcome);
    if (result < 0) return -1;
    return result == 1 ? 1 : 0;
}

/**
 * Replace the stock uninstall progress page with the native one.
 * @param parent - Uninstaller window that owns the page.
 * @param text - Line-feed separated fields: edition, product, version label, version, heading, status format.
 * @param whale - File path of the white whale glyph.
 * @param dark - Whether the page uses the dark appearance.
 * @param dpi - DPI of the owning window.
 * @returns The page window, or null when it could not be created.
 */
extern "C" __declspec(dllexport) HWND __cdecl UninstallerShowProgress(HWND parent, LPCWSTR text, LPCWSTR whale, BOOL dark, UINT dpi) {
    std::unique_ptr<uninstaller::Page> page = uninstaller::CreatePage(uninstaller::Mode::Progress, text, 6, whale, dark != FALSE, dpi, nullptr);
    if (!page) return nullptr;
    HWND window = uninstaller::CreatePageWindow(parent, page.get());
    if (!window) return nullptr;
    // The window owns the page from here; WM_NCDESTROY releases it.
    uninstaller::Page* owned = page.release();
    owned->watchParent = SetWindowSubclass(parent, uninstaller::StockPageProc, uninstaller::kWatchId, 0) != FALSE;
    uninstaller::HideStockPages(window);
    return window;
}

/**
 * Pump the UI for the bounded final animation, including a painted 100% frame.
 * @param window - Page window returned by UninstallerShowProgress.
 * @returns Whether the page is still available.
 */
extern "C" __declspec(dllexport) BOOL __cdecl UninstallerFinishProgress(HWND window) {
    auto* page = reinterpret_cast<uninstaller::Page*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (!page) return FALSE;
    const ULONGLONG started = GetTickCount64();
    page->progress.Complete(started);
    while (IsWindow(window) && GetTickCount64() - started < 750) {
        MSG message;
        if (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            if (message.message == WM_QUIT) {
                PostQuitMessage(static_cast<int>(message.wParam));
                return FALSE;
            }
            TranslateMessage(&message);
            DispatchMessageW(&message);
        } else {
            MsgWaitForMultipleObjectsEx(0, nullptr, 16, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
        }
    }
    if (!IsWindow(window)) return FALSE;
    page->progress.Tick(GetTickCount64());
    InvalidateRect(window, nullptr, FALSE);
    UpdateWindow(window);
    SetPropW(window, uninstaller::kCompletedProperty, reinterpret_cast<HANDLE>(100));
    return TRUE;
}

/**
 * Show the finish page until the user closes it.
 * @param parent - Uninstaller window that owns the page.
 * @param text - Line-feed separated fields: edition, product, version label, version, title, body, repository label, repository URL, close label.
 * @param whale - File path of the white whale glyph.
 * @param dark - Whether the page uses the dark appearance.
 * @param dpi - DPI of the owning window.
 */
extern "C" __declspec(dllexport) void __cdecl UninstallerFinish(HWND parent, LPCWSTR text, LPCWSTR whale, BOOL dark, UINT dpi) {
    int outcome = -1;
    std::unique_ptr<uninstaller::Page> page = uninstaller::CreatePage(uninstaller::Mode::Finish, text, 9, whale, dark != FALSE, dpi, &outcome);
    if (!page) return;
    uninstaller::Run(parent, std::move(page), &outcome);
}
