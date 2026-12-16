// Shared palette, fonts, drawing primitives and window helpers for the native installer and uninstaller pages.
#pragma once
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <gdiplus.h>
#include <algorithm>
#include <cmath>
#include <memory>
#include <string>
#include <vector>

namespace ui {

using Gdiplus::ARGB;
using Gdiplus::Color;
using Gdiplus::Graphics;
using Gdiplus::GraphicsPath;
using Gdiplus::REAL;
using Gdiplus::RectF;
using Gdiplus::SolidBrush;

constexpr wchar_t kFontFace[] = L"Microsoft YaHei UI";

// The installer theme; the brand panel keeps the product's dark identity in both appearances.
struct Palette {
    bool dark = false;
    ARGB background = 0;
    ARGB ink = 0;
    ARGB secondary = 0;
    ARGB primary = 0;
    ARGB primaryHover = 0;
    ARGB primaryPressed = 0;
    ARGB primaryInk = 0;
    ARGB controlHover = 0;
    ARGB controlPressed = 0;
    ARGB track = 0;
    ARGB border = 0;
    ARGB link = 0;
    ARGB panelStart = 0;
    ARGB panelEnd = 0;
    ARGB panelInk = 0;
    ARGB accent = 0;
};

/** @param dark - Whether the system appearance is dark. @returns The matching native palette. */
inline Palette ResolvePalette(bool dark) {
    Palette palette;
    palette.dark = dark;
    palette.background = dark ? 0xFF151517 : 0xFFFFFFFF;
    palette.ink = dark ? 0xFFFFFFFF : 0xFF0F1115;
    palette.secondary = dark ? 0xFFB9BEC8 : 0xFF646B75;
    palette.primary = dark ? 0xFFF9FAFB : 0xFF0F1115;
    palette.primaryHover = dark ? 0xFFE9ECF2 : 0xFF2D3135;
    palette.primaryPressed = dark ? 0xFFD4DBE9 : 0xFF000000;
    palette.primaryInk = dark ? 0xFF15110F : 0xFFFFFFFF;
    palette.controlHover = dark ? 0xFF303034 : 0xFFEEF0F2;
    palette.controlPressed = dark ? 0xFF45454B : 0xFFD4DBE9;
    palette.track = dark ? 0xFF61666B : 0xFFE9ECF2;
    palette.border = dark ? 0xFF61666B : 0xFFBBC0C8;
    palette.link = dark ? 0xFF7AAAFF : 0xFF4176E6;
    palette.panelStart = 0xFF1B1B1C;
    palette.panelEnd = 0xFF0F1115;
    palette.panelInk = 0xFFFFFFFF;
    palette.accent = dark ? 0xFF7AAAFF : 0xFF4176E6;
    return palette;
}

/** @param color - Opaque ARGB. @param alpha - Opacity from 0 to 255. @returns The color with the requested opacity. */
inline ARGB WithAlpha(ARGB color, int alpha) {
    return (color & 0x00FFFFFF) | (static_cast<ARGB>(std::clamp(alpha, 0, 255)) << 24);
}

// Logical pixels at 96 DPI; pages scale their graphics by the window's DPI.
struct Fonts {
    Gdiplus::FontFamily family{kFontFace};
    Gdiplus::Font display{&family, 28, Gdiplus::FontStyleBold, Gdiplus::UnitPixel};
    Gdiplus::Font title{&family, 20, Gdiplus::FontStyleBold, Gdiplus::UnitPixel};
    Gdiplus::Font heading{&family, 16, Gdiplus::FontStyleBold, Gdiplus::UnitPixel};
    Gdiplus::Font body{&family, 14, Gdiplus::FontStyleRegular, Gdiplus::UnitPixel};
    Gdiplus::Font label{&family, 12, Gdiplus::FontStyleRegular, Gdiplus::UnitPixel};
    Gdiplus::Font button{&family, 14, Gdiplus::FontStyleRegular, Gdiplus::UnitPixel};
};

inline void Prepare(Graphics& graphics) {
    graphics.SetSmoothingMode(Gdiplus::SmoothingModeAntiAlias);
    graphics.SetPixelOffsetMode(Gdiplus::PixelOffsetModeHalf);
    graphics.SetTextRenderingHint(Gdiplus::TextRenderingHintAntiAliasGridFit);
}

inline void RoundRect(GraphicsPath& path, const RectF& bounds, REAL radius) {
    const REAL diameter = std::min(radius * 2, std::min(bounds.Width, bounds.Height));
    path.AddArc(bounds.X, bounds.Y, diameter, diameter, 180.0f, 90.0f);
    path.AddArc(bounds.X + bounds.Width - diameter, bounds.Y, diameter, diameter, 270.0f, 90.0f);
    path.AddArc(bounds.X + bounds.Width - diameter, bounds.Y + bounds.Height - diameter, diameter, diameter, 0.0f, 90.0f);
    path.AddArc(bounds.X, bounds.Y + bounds.Height - diameter, diameter, diameter, 90.0f, 90.0f);
    path.CloseFigure();
}

inline void FillRoundRect(Graphics& graphics, const RectF& bounds, REAL radius, ARGB color) {
    GraphicsPath path;
    RoundRect(path, bounds, radius);
    SolidBrush brush{Color(color)};
    graphics.FillPath(&brush, &path);
}

inline void StrokeRoundRect(Graphics& graphics, const RectF& bounds, REAL radius, ARGB color, REAL width) {
    GraphicsPath path;
    RoundRect(path, bounds, radius);
    Gdiplus::Pen pen(Color(color), width);
    graphics.DrawPath(&pen, &path);
}

inline void DrawText(Graphics& graphics, const std::wstring& text, Gdiplus::Font& font, const RectF& bounds, ARGB color,
                     Gdiplus::StringAlignment horizontal = Gdiplus::StringAlignmentNear,
                     Gdiplus::StringAlignment vertical = Gdiplus::StringAlignmentNear) {
    Gdiplus::StringFormat format;
    format.SetAlignment(horizontal);
    format.SetLineAlignment(vertical);
    format.SetTrimming(Gdiplus::StringTrimmingEllipsisWord);
    SolidBrush brush{Color(color)};
    graphics.DrawString(text.c_str(), -1, &font, bounds, &format, &brush);
}

// Uppercase edition labels track their letters; the caller supplies the logical advance.
inline void DrawSpacedText(Graphics& graphics, const std::wstring& text, Gdiplus::Font& font, REAL x, REAL y, REAL spacing, ARGB color) {
    Gdiplus::StringFormat format;
    SolidBrush brush{Color(color)};
    for (const wchar_t character : text) {
        const wchar_t glyph[2] = {character, L'\0'};
        RectF measured;
        graphics.MeasureString(glyph, 1, &font, Gdiplus::PointF(0, 0), &format, &measured);
        graphics.DrawString(glyph, 1, &font, Gdiplus::PointF(x, y), &format, &brush);
        x += measured.Width + spacing;
    }
}

enum class ButtonState { Rest, Hover, Pressed, Disabled };

inline void PaintButton(Graphics& graphics, const Palette& palette, const RectF& bounds, REAL radius, bool primary,
                        ButtonState state, const std::wstring& label, Gdiplus::Font& font, bool focused = false) {
    ARGB fill = 0;
    ARGB ink = palette.ink;
    if (primary) {
        fill = state == ButtonState::Pressed ? palette.primaryPressed
            : state == ButtonState::Hover ? palette.primaryHover : palette.primary;
        ink = palette.primaryInk;
    } else if (state == ButtonState::Pressed) {
        fill = palette.controlPressed;
    } else if (state == ButtonState::Hover) {
        fill = palette.controlHover;
    }
    if (state == ButtonState::Disabled) ink = WithAlpha(ink, 96);
    if (fill != 0) FillRoundRect(graphics, bounds, radius, state == ButtonState::Disabled ? WithAlpha(fill, 120) : fill);
    if (focused) StrokeRoundRect(graphics, RectF(bounds.X - 2, bounds.Y - 2, bounds.Width + 4, bounds.Height + 4), radius + 2, palette.accent, 2);
    DrawText(graphics, label, font, bounds, ink, Gdiplus::StringAlignmentCenter, Gdiplus::StringAlignmentCenter);
}

/** @returns Whether the point lies inside the rectangle. */
inline bool Contains(const RectF& bounds, int x, int y) {
    return x >= bounds.X && x < bounds.X + bounds.Width && y >= bounds.Y && y < bounds.Y + bounds.Height;
}

// The product identity surface: a 155 degree gradient with an accent glow in the top-right corner
// and the ring ornament of the in-app about page.
inline void PaintBrandPanel(Graphics& graphics, const Palette& palette, const RectF& bounds) {
    Gdiplus::LinearGradientBrush base(bounds, Color(palette.panelStart), Color(palette.panelEnd), 295.0f);
    graphics.FillRectangle(&base, bounds);
    const Gdiplus::GraphicsState state = graphics.Save();
    graphics.SetClip(bounds, Gdiplus::CombineModeReplace);
    {
        GraphicsPath glow;
        glow.AddEllipse(bounds.GetRight() - bounds.Width * 0.67f, bounds.Y - bounds.Height * 0.67f,
                        bounds.Width * 1.34f, bounds.Height * 1.34f);
        Gdiplus::PathGradientBrush brush(&glow);
        brush.SetCenterColor(Color(WithAlpha(palette.accent, 112)));
        Color surround[1] = {Color(WithAlpha(palette.accent, 0))};
        INT count = 1;
        brush.SetSurroundColors(surround, &count);
        graphics.FillPath(&brush, &glow);
    }
    {
        const REAL centerX = bounds.GetRight() - 20, centerY = bounds.Y + 160;
        const REAL radii[] = {120.0f, 156.0f, 192.0f};
        for (const REAL radius : radii) {
            SolidBrush ring(Color(WithAlpha(palette.panelInk, 5)));
            graphics.FillEllipse(&ring, centerX - radius, centerY - radius, radius * 2, radius * 2);
        }
        const REAL inner = radii[0] - 1;
        SolidBrush cut(Color(palette.panelEnd));
        graphics.FillEllipse(&cut, centerX - inner, centerY - inner, inner * 2, inner * 2);
        Gdiplus::Pen edge(Color(WithAlpha(palette.panelInk, 20)), 1);
        graphics.DrawEllipse(&edge, centerX - radii[0], centerY - radii[0], radii[0] * 2, radii[0] * 2);
    }
    graphics.Restore(state);
}

// A filled rounded bar; the track uses the full width and the value uses `fraction` of it.
inline void PaintBar(Graphics& graphics, const RectF& bounds, ARGB track, ARGB ink, double fraction) {
    const REAL radius = bounds.Height / 2;
    FillRoundRect(graphics, bounds, radius, track);
    const REAL width = static_cast<REAL>(std::clamp(fraction, 0.0, 1.0)) * bounds.Width;
    if (width <= 0) return;
    FillRoundRect(graphics, RectF(bounds.X, bounds.Y, std::max(width, bounds.Height), bounds.Height), radius, ink);
}

/** @param text - Fields separated by line feeds. @returns One entry per field, padded with empty strings. */
inline std::vector<std::wstring> SplitFields(LPCWSTR text, size_t expected) {
    std::vector<std::wstring> fields;
    fields.reserve(expected);
    const std::wstring source(text ? text : L"");
    size_t start = 0;
    while (fields.size() + 1 < expected) {
        const size_t end = source.find(L'\n', start);
        if (end == std::wstring::npos) break;
        fields.push_back(source.substr(start, end - start));
        start = end + 1;
    }
    fields.push_back(source.substr(start));
    fields.resize(expected);
    return fields;
}

/** @param color - Opaque ARGB. @returns The matching GDI COLORREF. */
inline COLORREF ToColorRef(ARGB color) {
    return RGB((color >> 16) & 0xFF, (color >> 8) & 0xFF, color & 0xFF);
}

/** @param window - Window to scale against. @returns Its DPI, or 96 when the system cannot report one. */
inline UINT WindowDpi(HWND window) {
    const HMODULE user = GetModuleHandleW(L"user32.dll");
#pragma warning(push)
#pragma warning(disable: 4191)
    const auto getDpi = user ? reinterpret_cast<decltype(&GetDpiForWindow)>(GetProcAddress(user, "GetDpiForWindow")) : nullptr;
#pragma warning(pop)
    const UINT dpi = getDpi ? getDpi(window) : 96;
    return dpi ? dpi : 96;
}

// Keeps GDI+ running for the owner's lifetime; declare it before any GDI+ member so it is released last.
class GdiplusScope {
public:
    GdiplusScope() {
        Gdiplus::GdiplusStartupInput startup;
        Gdiplus::GdiplusStartup(&token_, &startup, nullptr);
    }
    GdiplusScope(const GdiplusScope&) = delete;
    GdiplusScope& operator=(const GdiplusScope&) = delete;
    ~GdiplusScope() { if (token_) Gdiplus::GdiplusShutdown(token_); }

    /** @returns Whether GDI+ is available. */
    bool Ready() const { return token_ != 0; }

private:
    ULONG_PTR token_ = 0;
};

// An opaque offscreen surface shared by GDI+ drawing and the window's GDI blit.
class Surface {
public:
    Surface() = default;
    Surface(const Surface&) = delete;
    Surface& operator=(const Surface&) = delete;
    ~Surface() { Reset(); }

    /** @param width - Width in physical pixels. @param height - Height in physical pixels. @returns Whether the surface is usable. */
    bool Create(int width, int height) {
        Reset();
        if (width <= 0 || height <= 0) return false;
        BITMAPINFO info = {};
        info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
        info.bmiHeader.biWidth = width;
        info.bmiHeader.biHeight = -height;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        info.bmiHeader.biCompression = BI_RGB;
        void* pixels = nullptr;
        dc_ = CreateCompatibleDC(nullptr);
        handle_ = CreateDIBSection(nullptr, &info, DIB_RGB_COLORS, &pixels, nullptr, 0);
        if (!dc_ || !handle_) { Reset(); return false; }
        previous_ = SelectObject(dc_, handle_);
        if (!previous_) { Reset(); return false; }
        bitmap_ = std::make_unique<Gdiplus::Bitmap>(width, height, width * 4, PixelFormat32bppPARGB, static_cast<BYTE*>(pixels));
        if (!bitmap_ || bitmap_->GetLastStatus() != Gdiplus::Ok) { Reset(); return false; }
        width_ = width;
        height_ = height;
        return true;
    }

    void Reset() {
        bitmap_.reset();
        if (previous_) SelectObject(dc_, previous_);
        if (handle_) DeleteObject(handle_);
        if (dc_) DeleteDC(dc_);
        dc_ = nullptr;
        handle_ = nullptr;
        previous_ = nullptr;
        width_ = 0;
        height_ = 0;
    }

    /** @returns The drawing target, or null before a successful Create. */
    Gdiplus::Bitmap* Target() { return bitmap_.get(); }
    /** GDI operations must finish before the next GDI+ paint. */
    HDC Device() const { return dc_; }
    /** @returns The surface width in physical pixels. */
    int Width() const { return width_; }
    /** @returns The surface height in physical pixels. */
    int Height() const { return height_; }

    /** @param target - Window device context. @param area - Destination rectangle in physical pixels. */
    void Present(HDC target, const RECT& area) {
        BitBlt(target, area.left, area.top, area.right - area.left, area.bottom - area.top,
               dc_, area.left, area.top, SRCCOPY);
    }

private:
    std::unique_ptr<Gdiplus::Bitmap> bitmap_;
    HDC dc_ = nullptr;
    HBITMAP handle_ = nullptr;
    HGDIOBJ previous_ = nullptr;
    int width_ = 0;
    int height_ = 0;
};

inline HRESULT ApplyDwmFrame(HWND window) {
    // DWM retains native transitions; WM_NCCALCSIZE removes the visible caption.
    SetWindowLongW(window, GWL_STYLE, GetWindowLongW(window, GWL_STYLE) | WS_THICKFRAME | WS_CAPTION);
    const DWMNCRENDERINGPOLICY policy = DWMNCRP_ENABLED;
    HRESULT result = DwmSetWindowAttribute(window, DWMWA_NCRENDERING_POLICY, &policy, sizeof(policy));
    if (FAILED(result)) return result;
    const DWORD rounded = 2;
    // Windows 10 does not support the Windows 11 corner preference.
    DwmSetWindowAttribute(window, 33, &rounded, sizeof(rounded));
    const MARGINS margins = {1, 1, 1, 1};
    result = DwmExtendFrameIntoClientArea(window, &margins);
    SetWindowPos(window, nullptr, 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    return result;
}

inline LRESULT CALLBACK FrameProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam, UINT_PTR id, DWORD_PTR) {
    if (message == WM_NCCALCSIZE && wparam) return 0;
    // Activation must not repaint the standard frame over the custom client area.
    if (message == WM_NCACTIVATE) return DefSubclassProc(window, message, wparam, -1);
    if (message == WM_NCHITTEST) {
        const LRESULT hit = DefSubclassProc(window, message, wparam, lparam);
        // Fixed-size windows take their drag area from the page that owns the client area.
        return hit >= HTLEFT && hit <= HTBOTTOMRIGHT ? HTCLIENT : hit;
    }
    if (message == WM_NCDESTROY) {
        if (auto cover = RemovePropW(window, L"HarnessInstaller.Cover")) DeleteObject(cover);
        RemoveWindowSubclass(window, FrameProc, id);
    }
    return DefSubclassProc(window, message, wparam, lparam);
}

// A stock NSIS page stays available but never becomes visible under a native page.
inline LRESULT CALLBACK HiddenPageProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam, UINT_PTR id, DWORD_PTR) {
    if (message == WM_WINDOWPOSCHANGING) {
        auto* position = reinterpret_cast<WINDOWPOS*>(lparam);
        position->flags = (position->flags & ~SWP_SHOWWINDOW) | SWP_HIDEWINDOW;
    }
    if (message == WM_NCDESTROY) RemoveWindowSubclass(window, HiddenPageProc, id);
    return DefSubclassProc(window, message, wparam, lparam);
}

/** @param page - Stock page to keep hidden. @returns Whether the page accepted the subclass. */
inline bool KeepPageHidden(HWND page) {
    return SetWindowSubclass(page, HiddenPageProc, 1, 0) != FALSE;
}

// Caption controls sit in the top-right 96 logical pixels of a fixed-width window.
constexpr int kCaptionTop = 8;
constexpr int kCaptionSize = 40;
constexpr int kCaptionHeight = 32;
constexpr int kCaptionBand = 48;

/** @returns SC_CLOSE or SC_MINIMIZE for a point in the caption band, or 0 elsewhere. */
inline UINT CaptionCommand(int width, UINT dpi, LPARAM position) {
    const int x = static_cast<short>(LOWORD(position));
    const int y = static_cast<short>(HIWORD(position));
    if (y < 0 || y >= MulDiv(kCaptionBand, dpi, 96) || x < MulDiv(width - 96, dpi, 96) || x >= MulDiv(width, dpi, 96)) return 0;
    return x >= MulDiv(width - 52, dpi, 96) ? SC_CLOSE : SC_MINIMIZE;
}

/** @returns The caption band rectangle in physical pixels. */
inline RECT CaptionBounds(int width, UINT dpi) {
    return RECT{MulDiv(width - 96, dpi, 96), 0, MulDiv(width, dpi, 96), MulDiv(kCaptionBand, dpi, 96)};
}

// A transparent background leaves the page's own surface under the caption band.
inline void PaintCaptionButtons(Graphics& graphics, const Palette& palette, int width, ARGB background, ARGB ink,
                                UINT hoveredCommand, UINT pressedCommand) {
    if (background >> 24) {
        SolidBrush fill{Color(background)};
        graphics.FillRectangle(&fill, static_cast<REAL>(width - 96), 0.0f, 96.0f, static_cast<REAL>(kCaptionBand));
    }
    Gdiplus::FontFamily family(kFontFace);
    Gdiplus::Font font(&family, 16, Gdiplus::FontStyleRegular, Gdiplus::UnitPixel);
    Gdiplus::StringFormat centered;
    centered.SetAlignment(Gdiplus::StringAlignmentCenter);
    centered.SetLineAlignment(Gdiplus::StringAlignmentCenter);
    SolidBrush brush{Color(ink)};
    for (const UINT command : {SC_MINIMIZE, SC_CLOSE}) {
        const int x = command == SC_MINIMIZE ? width - 96 : width - 52;
        if (hoveredCommand == command && (!pressedCommand || pressedCommand == command)) {
            const bool pressed = pressedCommand == command;
            FillRoundRect(graphics, RectF(static_cast<REAL>(x), kCaptionTop, 40, 40), 10,
                          pressed ? palette.controlPressed : palette.controlHover);
        }
        graphics.DrawString(command == SC_MINIMIZE ? L"\x2212" : L"\x00d7", -1, &font,
                            RectF(static_cast<REAL>(x), kCaptionTop, 40, kCaptionHeight), &centered, &brush);
    }
}

}  // namespace ui
