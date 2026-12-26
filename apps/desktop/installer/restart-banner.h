#pragma once
#include <algorithm>
#include <new>
#include "restart-text.h"
namespace restart_banner {
constexpr wchar_t stateKey[] = L"HarnessInstaller.RestartBanner";
constexpr wchar_t productName[] = L"DeepSeek Harness Uncensored";
constexpr int iconId = 0xffff, titleId = 76, bodyId = 1030;
constexpr UINT_PTR motionTimer = 1;
struct Style {
    DLGPROC previous;
    HBRUSH brush;
    HFONT font;
    HFONT titleFont;
    COLORREF background;
    COLORREF foreground;
    COLORREF secondary;
    COLORREF track;
    COLORREF accent;
    HBITMAP bitmap;
    RECT indicator;
    bool animate;
};

// The installer provides no percentage. A moving segment indicates activity only.
inline void DrawActivity(HDC dc, const Style& style) {
    const auto& track = style.indicator;
    const int width = track.right - track.left;
    const int segment = width / 4;
    const double phase = (GetTickCount64() % 2200) / 2200.0;
    const int offset = style.animate
        ? static_cast<int>((width - segment) * (0.5 - 0.5 * std::cos(6.28318530718 * phase)))
        : (width - segment) / 2;
    const RECT highlight{track.left + offset, track.top, track.left + offset + segment, track.bottom};
    const auto brush = static_cast<HBRUSH>(GetStockObject(DC_BRUSH));
    const COLORREF previous = SetDCBrushColor(dc, style.track);
    FillRect(dc, &track, brush);
    SetDCBrushColor(dc, style.accent);
    FillRect(dc, &highlight, brush);
    SetDCBrushColor(dc, previous);
}

inline INT_PTR CALLBACK DialogProc(HWND window, UINT message, WPARAM wp, LPARAM lp) {
    auto* state = static_cast<Style*>(GetPropW(window, stateKey));
    if (message == WM_TIMER && wp == motionTimer) {
        InvalidateRect(window, &state->indicator, FALSE);
        return TRUE;
    }
    if (message == WM_NCCALCSIZE && wp) {
        SetWindowLongPtrW(window, DWLP_MSGRESULT, 0);
        return TRUE;
    }
    // Static labels pass pointer hits to the dialog. Let Windows own the move loop.
    if (message == WM_NCHITTEST) {
        SetWindowLongPtrW(window, DWLP_MSGRESULT, HTCAPTION);
        return TRUE;
    }
    if (message == WM_PAINT || message == WM_PRINTCLIENT) {
        PAINTSTRUCT paint{};
        HDC dc = message == WM_PAINT ? BeginPaint(window, &paint) : reinterpret_cast<HDC>(wp);
        RECT bounds{};
        GetClientRect(window, &bounds);
        FillRect(dc, &bounds, state->brush);
        DrawActivity(dc, *state);
        if (message == WM_PAINT) EndPaint(window, &paint);
        return TRUE;
    }
    if (message == WM_DRAWITEM && wp == bodyId && state->bitmap) {
        const auto* item = reinterpret_cast<DRAWITEMSTRUCT*>(lp);
        HDC source = CreateCompatibleDC(item->hDC);
        if (source) {
            HGDIOBJ old = SelectObject(source, state->bitmap);
            const BOOL drawn = BitBlt(item->hDC, 0, 0, item->rcItem.right, item->rcItem.bottom, source, 0, 0, SRCCOPY);
            SelectObject(source, old);
            DeleteDC(source);
            if (drawn) return TRUE;
        }
        SetWindowLongPtrW(item->hwndItem, GWL_STYLE, GetWindowLongPtrW(item->hwndItem, GWL_STYLE) & ~SS_TYPEMASK);
        InvalidateRect(item->hwndItem, nullptr, TRUE);
        return TRUE;
    }
    if (message == WM_CTLCOLORDLG || message == WM_CTLCOLORSTATIC) {
        const auto dc = reinterpret_cast<HDC>(wp);
        SetTextColor(dc, message == WM_CTLCOLORSTATIC && GetDlgCtrlID(reinterpret_cast<HWND>(lp)) == bodyId
            ? state->secondary : state->foreground);
        SetBkColor(dc, state->background);
        return reinterpret_cast<INT_PTR>(state->brush);
    }
    auto result = state->previous(window, message, wp, lp);
    if (message == WM_NCDESTROY) {
        KillTimer(window, motionTimer);
        RemovePropW(window, stateKey);
        DeleteObject(state->font);
        DeleteObject(state->brush);
        DeleteObject(state->titleFont);
        DeleteObject(state->bitmap);
        delete state;
    }
    return result;
}
}

// Size the localized paragraph with the font and wrapping used by its static control.
static void InstallerStyleRestartBanner(HWND window, LPCWSTR text, LPCWSTR locale, bool darkTheme) {
    const auto palette = ui::ResolvePalette(darkTheme);
    const COLORREF background = ui::ToColorRef(palette.background);
    const COLORREF foreground = ui::ToColorRef(palette.ink);
    const COLORREF secondary = ui::ToColorRef(palette.secondary);
    constexpr int logicalFontSize = 14;
    const auto face = ui::kFontFace;
    const HWND label = GetDlgItem(window, restart_banner::bodyId);
    const HWND icon = GetDlgItem(window, restart_banner::iconId);
    const HWND title = GetDlgItem(window, restart_banner::titleId);
    if (!label || !icon || !title) return;
    const HMODULE user = GetModuleHandleW(L"user32.dll");
#pragma warning(push)
#pragma warning(disable: 4191)
    const auto getDpi = reinterpret_cast<decltype(&GetDpiForWindow)>(GetProcAddress(user, "GetDpiForWindow"));
#pragma warning(pop)
    const UINT dpi = getDpi ? getDpi(window) : 96;
    const auto px = [dpi](int value) { return MulDiv(value, dpi, 96); };
    HMODULE module;
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN,
        reinterpret_cast<LPCWSTR>(&restart_banner::DialogProc), &module)) return;
    auto* state = new (std::nothrow) restart_banner::Style{
        reinterpret_cast<DLGPROC>(GetWindowLongPtrW(window, DWLP_DLGPROC)), CreateSolidBrush(background),
        CreateFontW(-px(logicalFontSize), 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
            OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, face),
        CreateFontW(-px(17), 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
            OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, face),
        background, foreground, secondary, ui::ToColorRef(palette.track), ui::ToColorRef(palette.accent), nullptr, {}, false};
    if (!state) return;
    if (!state->brush || !state->titleFont || !state->font || !SetPropW(window, restart_banner::stateKey, state)) {
        DeleteObject(state->font);
        DeleteObject(state->brush);
        DeleteObject(state->titleFont);
        delete state;
        return;
    }
    SetWindowLongPtrW(window, DWLP_DLGPROC, reinterpret_cast<LONG_PTR>(&restart_banner::DialogProc));
    const int padding = px(24), gap = px(16), iconSize = px(40);
    const bool hasIcon = SendMessageW(icon, STM_GETICON, 0, 0) != 0;
    const int textLeft = padding + (hasIcon ? iconSize + gap : 0);
    HDC dc = GetDC(window);
    HGDIOBJ previous = SelectObject(dc, state->titleFont);
    RECT heading{};
    DrawTextW(dc, restart_banner::productName, -1, &heading, DT_CALCRECT | DT_SINGLELINE | DT_NOPREFIX);
    const int width = std::max<int>(px(432), textLeft + heading.right + padding);
    const int bodyWidth = width - textLeft - padding;
    RECT paragraph{0, 0, bodyWidth, 0};
    SelectObject(dc, state->font);
    DrawTextW(dc, text, -1, &paragraph, DT_CALCRECT | DT_WORDBREAK | DT_NOPREFIX | DT_EDITCONTROL);
    SelectObject(dc, previous);
    ReleaseDC(window, dc);
    state->bitmap = RenderRestartParagraph(window, text, face, locale, logicalFontSize, bodyWidth, dpi,
        background, secondary, paragraph.bottom);
    const int titleHeight = std::max<int>(px(24), heading.bottom), titleGap = px(6);
    const int textHeight = titleHeight + titleGap + paragraph.bottom;
    const int trackTop = padding + std::max(iconSize, textHeight) + px(18);
    state->indicator = {padding, trackTop, width - padding, trackTop + px(3)};
    const int height = state->indicator.bottom + px(20);
    // The stock Banner dialog has a raised system edge outside the themed client area.
    SetWindowLongPtrW(window, GWL_STYLE, GetWindowLongPtrW(window, GWL_STYLE) & ~DS_MODALFRAME);
    SetWindowLongPtrW(window, GWL_EXSTYLE, GetWindowLongPtrW(window, GWL_EXSTYLE) &
        ~(WS_EX_DLGMODALFRAME | WS_EX_WINDOWEDGE));
    const BOOL dark = darkTheme;
    DwmSetWindowAttribute(window, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));
    ui::ApplyDwmFrame(window);
    RECT client{}, outer{};
    GetClientRect(window, &client);
    GetWindowRect(window, &outer);
    const int newWidth = width + outer.right - outer.left - client.right;
    const int newHeight = height + outer.bottom - outer.top - client.bottom;
    SetWindowPos(window, nullptr, (outer.left + outer.right - newWidth) / 2,
        (outer.top + outer.bottom - newHeight) / 2, newWidth, newHeight, SWP_NOACTIVATE | SWP_NOZORDER);
    SetWindowLongPtrW(title, GWL_STYLE, (GetWindowLongPtrW(title, GWL_STYLE) & ~SS_TYPEMASK) | SS_LEFT | SS_NOPREFIX);
    SetWindowTextW(title, restart_banner::productName);
    SendMessageW(title, WM_SETFONT, reinterpret_cast<WPARAM>(state->titleFont), FALSE);
    SetWindowPos(title, nullptr, textLeft, padding, bodyWidth, titleHeight, SWP_NOZORDER | SWP_SHOWWINDOW);
    const LONG_PTR style = GetWindowLongPtrW(label, GWL_STYLE);
    SetWindowLongPtrW(label, GWL_STYLE, (style & ~SS_TYPEMASK) | (state->bitmap ? SS_OWNERDRAW : SS_LEFT) | SS_NOPREFIX | SS_EDITCONTROL);
    SendMessageW(label, WM_SETFONT, reinterpret_cast<WPARAM>(state->font), FALSE);
    SetWindowPos(icon, nullptr, padding, padding, iconSize, iconSize, SWP_NOZORDER | (hasIcon ? SWP_SHOWWINDOW : SWP_HIDEWINDOW));
    SetWindowPos(label, nullptr, textLeft, padding + titleHeight + titleGap, bodyWidth, paragraph.bottom, SWP_NOZORDER);
    BOOL motion = FALSE;
    if (SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &motion, 0) && motion)
        state->animate = SetTimer(window, restart_banner::motionTimer, 32, nullptr) != 0;
    RedrawWindow(window, nullptr, nullptr, RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN | RDW_UPDATENOW);
}
