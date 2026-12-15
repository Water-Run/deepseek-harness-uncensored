// The installer tile: a frame strip that the native pages draw one frame of.
#pragma once
#include <windows.h>
#include <gdiplus.h>
#include <algorithm>
#include <cmath>
#include <memory>
#include <string>
#include "ui.h"

namespace brand {

/** A PNG grid of equally sized frames; one frame is drawn into the tile rectangle. */
class Sequence {
public:
    Sequence() = default;
    Sequence(const Sequence&) = delete;
    Sequence& operator=(const Sequence&) = delete;

    /**
     * Load a frame strip.
     * @param path - PNG grid of equally sized frames.
     * @param columns - Frames per row.
     * @param frames - Frames in the strip.
     * @returns Whether the strip matched the declared grid.
     */
    bool Load(LPCWSTR path, int columns, int frames) {
        if (!path || columns <= 0 || frames <= 0) return false;
        std::unique_ptr<Gdiplus::Bitmap> strip(Gdiplus::Bitmap::FromFile(path));
        if (!strip || strip->GetLastStatus() != Gdiplus::Ok) return false;
        const int rows = (frames + columns - 1) / columns;
        const int width = static_cast<int>(strip->GetWidth());
        const int height = static_cast<int>(strip->GetHeight());
        if (width % columns != 0 || height % rows != 0 || width / columns != 468 || height / rows != 246) return false;
        strip_ = std::move(strip);
        columns_ = columns;
        frames_ = frames;
        width_ = width / columns;
        height_ = height / rows;
        return true;
    }

    /** @returns Whether a strip is available. */
    bool Ready() const { return strip_ != nullptr; }
    /** @returns The frame count. */
    int Frames() const { return frames_; }

    /**
     * @param graphics - Destination graphics.
     * @param destination - Rectangle in the graphics' current units.
     * @param frame - Frame index; out-of-range values clamp to the strip.
     */
    void Draw(Gdiplus::Graphics& graphics, const ui::RectF& destination, int frame) const {
        if (!strip_) return;
        const int index = std::clamp(frame, 0, frames_ - 1);
        Gdiplus::ImageAttributes attributes;
        attributes.SetWrapMode(Gdiplus::WrapModeTileFlipXY);
        graphics.DrawImage(strip_.get(), destination,
                           static_cast<ui::REAL>((index % columns_) * width_),
                           static_cast<ui::REAL>((index / columns_) * height_),
                           static_cast<ui::REAL>(width_), static_cast<ui::REAL>(height_),
                           Gdiplus::UnitPixel, &attributes);
    }

private:
    std::unique_ptr<Gdiplus::Bitmap> strip_;
    int columns_ = 0, frames_ = 0, width_ = 0, height_ = 0;
};

// Logical setup dimensions at 96 DPI.
constexpr int kWidth = 780;
constexpr int kHeight = 484;
constexpr int kPanel = 312;
constexpr int kInset = 38;

struct Copy {
    std::wstring version, kernel, purge, heading, label, slogan;
};

/** Keep text legible as each wave leaves more ink. */
inline double Shade(double seconds) {
    const auto ease = [seconds](double start, double end) {
        const double x = std::clamp((seconds - start) / (end - start), 0.0, 1.0);
        return x * x * (3 - 2 * x);
    };
    const double shade = .11 * ease(2.83, 3.62) + .19 * ease(5.29, 6.17) + .18 * ease(7.2, 8.68);
    return shade + (1. - shade) * ease(8.76, 9.04);
}

inline ui::ARGB Grey(int initial, double shade) {
    const auto value = static_cast<unsigned>(std::lround(initial - (initial - 9) * shade));
    return 0xff000000u | value * 0x010101u;
}

/** Layout shared by the three installer pages. */
inline void DrawIdentity(Gdiplus::Graphics& g, ui::Fonts& fonts, Sequence& sequence, const Copy& copy,
                         int frame, double shade) {
    const bool dark = frame == sequence.Frames() - 1 || shade > .56;
    const auto palette = ui::ResolvePalette(dark);
    Gdiplus::LinearGradientBrush paper(ui::RectF(0, 0, kPanel, kHeight),
        Gdiplus::Color(Grey(250, shade)), Gdiplus::Color(Grey(232, shade)), 54.f);
    g.FillRectangle(&paper, 0, 0, kPanel, kHeight);
    sequence.Draw(g, ui::RectF(0, 13, kPanel, 164), frame);
    Gdiplus::Font title(&fonts.family, 24, Gdiplus::FontStyleBold, Gdiplus::UnitPixel);
    const auto minor = !dark && shade > .1 ? 0xff202020 : palette.secondary;
    ui::DrawText(g, L"DeepSeek Harness", title, ui::RectF(30, 192, 274, 38), palette.ink);
    ui::DrawText(g, L"Uncensored", title, ui::RectF(30, 223, 274, 38), palette.ink);
    ui::DrawText(g, copy.slogan, fonts.body, ui::RectF(31, 277, 260, 48), minor);
    Gdiplus::Pen separator(Gdiplus::Color(dark ? 0xff484848 : 0xffc6c6c6), 1.f);
    g.DrawLine(&separator, 32, 341, kPanel - 32, 341);
    ui::DrawText(g, copy.label, fonts.label, ui::RectF(30, 367, 254, 26), minor);
    ui::DrawText(g, copy.version, fonts.display, ui::RectF(28, 389, 272, 44), palette.ink);
}

inline void DrawDetails(Gdiplus::Graphics& g, ui::Fonts& fonts, const ui::Palette& palette, const Copy& copy) {
    const auto ink = palette.ink;
    ui::DrawText(g, copy.heading, fonts.display, ui::RectF(0, 4, 400, 46), ink);
    const WCHAR* labels[] = { L"DeepSeek Harness", L"dsh-purge", L"Windows" };
    const WCHAR* values[] = { copy.kernel.c_str(), copy.purge.c_str(), L"x64" };
    for (int i = 0; i < 3; ++i) {
        const ui::REAL y = 65.f + 34.f * i;
        ui::DrawText(g, labels[i], fonts.body, ui::RectF(1, y, 206, 28), palette.secondary);
        ui::DrawText(g, values[i], fonts.heading, ui::RectF(206, y - 1, 184, 28), ink, Gdiplus::StringAlignmentFar);
    }
    Gdiplus::Pen line(Gdiplus::Color(palette.dark ? 0xff393939 : 0xffdedede), 1.f);
    g.DrawLine(&line, 2, 176, 390, 176);
}

struct Panel {
    ui::GdiplusScope gdiplus;
    ui::Surface surface;
};

inline LRESULT CALLBACK PanelProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* panel = reinterpret_cast<Panel*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        panel = static_cast<Panel*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(panel));
        return 0;
    }
    if (message == WM_ERASEBKGND) return 1;
    if ((message == WM_PAINT || message == WM_PRINTCLIENT) && panel) {
        PAINTSTRUCT ps{};
        const bool print = message == WM_PRINTCLIENT;
        HDC dc = print ? reinterpret_cast<HDC>(wparam) : BeginPaint(window, &ps);
        if (print) GetClientRect(window, &ps.rcPaint);
        panel->surface.Present(dc, ps.rcPaint);
        if (!print) EndPaint(window, &ps);
        return 0;
    }
    if (message == WM_NCDESTROY) delete panel;
    return DefWindowProcW(window, message, wparam, lparam);
}

inline HWND MountPanel(HWND parent, LPCWSTR className, std::unique_ptr<Panel> panel, int x, int y, UINT dpi, LPCWSTR title) {
    WNDCLASSW type = {};
    type.lpfnWndProc = PanelProc;
    type.hInstance = GetModuleHandleW(nullptr);
    type.lpszClassName = className;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    HWND window = CreateWindowExW(0, className, title, WS_CHILD | WS_VISIBLE,
        MulDiv(x, dpi, 96), MulDiv(y, dpi, 96), panel->surface.Width(), panel->surface.Height(),
        parent, nullptr, type.hInstance, panel.get());
    if (window) panel.release();
    return window;
}
} // namespace brand

/** Render the installed version independently of the kernel and component versions. */
extern "C" __declspec(dllexport) BOOL __cdecl InstallerShowPanels(HWND parent, UINT dpi, BOOL dark, BOOL completed,
        LPCWSTR strip, int columns, int frames, LPCWSTR version, LPCWSTR kernel, LPCWSTR purge,
        LPCWSTR heading, LPCWSTR label, LPCWSTR slogan) {
    const brand::Copy copy{version, kernel, purge, heading, label, slogan};
    auto left = std::make_unique<brand::Panel>();
    auto right = std::make_unique<brand::Panel>();
    brand::Sequence sequence;
    const auto palette = ui::ResolvePalette(dark != FALSE);
    if (!left->gdiplus.Ready() || !right->gdiplus.Ready() || !sequence.Load(strip, columns, frames)
        || !left->surface.Create(MulDiv(brand::kPanel, dpi, 96), MulDiv(brand::kHeight, dpi, 96))
        || !right->surface.Create(MulDiv(396, dpi, 96), MulDiv(188, dpi, 96))) return FALSE;
    ui::Fonts fonts;
    {
        Gdiplus::Graphics graphics(left->surface.Target());
        ui::Prepare(graphics);
        graphics.ScaleTransform(dpi / 96.f, dpi / 96.f);
        graphics.SetInterpolationMode(Gdiplus::InterpolationModeHighQualityBicubic);
        brand::DrawIdentity(graphics, fonts, sequence, copy, completed ? frames - 1 : 0, completed ? 1 : 0);
    }
    {
        Gdiplus::Graphics graphics(right->surface.Target());
        ui::Prepare(graphics);
        graphics.Clear(Gdiplus::Color(palette.background));
        graphics.ScaleTransform(dpi / 96.f, dpi / 96.f);
        brand::DrawDetails(graphics, fonts, palette, copy);
    }
    const std::wstring name = L"DSHU " + copy.version;
    if (!brand::MountPanel(parent, L"HarnessInstallerBrand", std::move(left), 0, 0, dpi, name.c_str())) return FALSE;
    return brand::MountPanel(parent, L"HarnessInstallerDetails", std::move(right), brand::kPanel + brand::kInset, 54, dpi, heading) != nullptr;
}
