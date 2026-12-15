// The installer tile: a frame strip that the native pages draw one frame of.
#pragma once
#include <windows.h>
#include <gdiplus.h>
#include <algorithm>
#include <cmath>
#include <memory>
#include <string>
#include "ui.h"
#include "ink.h"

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
        if (!path || columns <= 0 || frames < 2 || frames % 2 != 0) return false;
        std::unique_ptr<Gdiplus::Bitmap> strip(Gdiplus::Bitmap::FromFile(path));
        if (!strip || strip->GetLastStatus() != Gdiplus::Ok) return false;
        const int rows = (frames + columns - 1) / columns;
        const int width = static_cast<int>(strip->GetWidth());
        const int height = static_cast<int>(strip->GetHeight());
        if (width % columns != 0 || height % rows != 0 || width / columns != 192 || height / rows != 192) return false;
        // Decode the PNG once. Repeated GDI+ conversion of the full grid stalls the UI thread.
        strip_.reset(strip->Clone(0, 0, width, height, PixelFormat32bppPARGB));
        if (!strip_ || strip_->GetLastStatus() != Gdiplus::Ok) return false;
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

// Draw both colors from the same whale pose so the body stays continuous at the wet edge.
inline void DrawMotion(Gdiplus::Graphics& g, Sequence& sequence, const ink::Scene& scene) {
    const auto saved = g.Save();
    g.SetClip(ui::RectF(0, 13, kPanel, 164), Gdiplus::CombineModeIntersect);
    g.TranslateTransform(156.f + static_cast<float>(scene.reaction), 95.f);
    const ui::RectF tile(-64.f, -64.f, 128.f, 128.f);
    const int pose = static_cast<int>(std::lround(scene.pose / 9. * (sequence.Frames() / 2 - 1)));
    if (scene.stain < 1.) sequence.Draw(g, tile, pose);
    if (scene.stain > 0.) {
        const auto inkState = g.Save();
        if (scene.stain < 1.) {
            // The remaining light patch contracts as ink from different edges coalesces.
            Gdiplus::GraphicsPath mask(Gdiplus::FillModeAlternate);
            mask.AddRectangle(ui::RectF(-150.f, -150.f, 300.f, 300.f));
            constexpr int samples = 72;
            Gdiplus::PointF boundary[samples];
            const double t = scene.time;
            const double radius = 92. * (1. - scene.stain);
            const double offset = 12. + 4. * std::sin(t * .93);
            for (int i = 0; i < samples; ++i) {
                const double u = 6.28318530718 * i / samples;
                const double crest = .115 * std::sin(3. * u + .92 * t) + .088 * std::cos(5. * u - 1.27 * t)
                    + .056 * std::sin(7. * u + 2.11 * t) + .029 * std::sin(11. * u - 1.6 * t);
                const double r = radius * (1. + crest * std::min(1., 6. * scene.stain));
                boundary[i] = Gdiplus::PointF(static_cast<float>(offset + r * std::cos(u)),
                                             static_cast<float>(-8. + r * std::sin(u)));
            }
            mask.AddPolygon(boundary, samples);
            g.SetClip(&mask, Gdiplus::CombineModeIntersect);
        }
        sequence.Draw(g, tile, sequence.Frames() - 1 - pose);
        g.Restore(inkState);
    }
    for (const auto& drop : scene.drops) {
        if (drop.across < .25 || drop.along < .25) continue;
        const auto transform = g.Save();
        g.TranslateTransform(static_cast<float>(drop.x), static_cast<float>(drop.y));
        g.RotateTransform(static_cast<float>(drop.angle));
        const float x = static_cast<float>(drop.along), y = static_cast<float>(drop.across);
        const float skew = drop.x < 0 ? .14f : -.14f;
        Gdiplus::GraphicsPath bead;
        bead.AddBezier(-x, 0.f, -x, -y * (1.33f - skew), x, -y * (1.33f + skew), x, 0.f);
        bead.AddBezier(x, 0.f, x, y * (1.33f + skew), -x, y * (1.33f - skew), -x, 0.f);
        Gdiplus::LinearGradientBrush fluid(ui::RectF(-x, -y, 2.f * x, 2.f * y),
            Gdiplus::Color(0xff252936), Gdiplus::Color(0xff050609), 68.f);
        g.FillPath(&fluid, &bead);
        Gdiplus::Pen highlight(Gdiplus::Color(0x6098a6b9), .72f);
        g.DrawArc(&highlight, -.77f*x, -.80f*y, 1.54f*x, 1.60f*y, 213.f, 53.f);
        g.Restore(transform);
    }
    g.Restore(saved);
}

inline ui::ARGB Grey(int initial, double shade) {
    const auto value = static_cast<unsigned>(std::lround(initial - (initial - 9) * shade));
    return 0xff000000u | value * 0x010101u;
}

/** Layout shared by the three installer pages. */
inline void DrawIdentity(Gdiplus::Graphics& g, ui::Fonts& fonts, Sequence& sequence, const Copy& copy,
                         int frame, double shade, const ink::Scene* scene = nullptr) {
    const bool dark = frame == sequence.Frames() - 1 || shade > .56;
    const auto palette = ui::ResolvePalette(dark);
    Gdiplus::LinearGradientBrush paper(ui::RectF(0, 0, kPanel, kHeight),
        Gdiplus::Color(Grey(250, shade)), Gdiplus::Color(Grey(232, shade)), 54.f);
    const Gdiplus::Color silver[] = {Grey(250, shade), Grey(228, shade), Grey(255, shade),
                                     Grey(244, shade), Grey(222, shade), Grey(242, shade)};
    const float stops[] = {0.f, .26f, .43f, .53f, .82f, 1.f};
    paper.SetInterpolationColors(silver, stops, 6);
    g.FillRectangle(&paper, 0, 0, kPanel, kHeight);
    if (scene) DrawMotion(g, sequence, *scene);
    else sequence.Draw(g, ui::RectF(92, 31, 128, 128), frame);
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
