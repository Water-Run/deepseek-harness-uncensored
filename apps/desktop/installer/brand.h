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

/**
 * Installation progress in percent paired with the story frame shown there. The generator's story
 * phases use the same points: the alert fills the preparing stage, the chase and the dyeing ride
 * the extraction, and the impact lands when extraction completes.
 */
struct Breakpoint {
    double progress;
    double frame;
};
constexpr Breakpoint kBreakpoints[] = {{0, 0}, {2, 12}, {94, 64}, {100, 71}};
constexpr int kBreakpointCount = static_cast<int>(sizeof(kBreakpoints) / sizeof(kBreakpoints[0]));
/** Frames of the generated strip the breakpoints were authored for. */
constexpr int kStoryFrames = 72;
/** First frame of the landing, where the dyed glyph lands on the logo. */
constexpr double kImpactFrame = 64;

// The slogan line both pages show under the brand strip, in 96-DPI logical pixels.
constexpr ui::REAL kSloganX = 48;
constexpr ui::REAL kSloganY = 410;
constexpr ui::REAL kSloganWidth = 504;
constexpr ui::REAL kSloganHeight = 26;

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
        if (width % columns != 0 || height % rows != 0 || width / columns <= 0 || height / rows <= 0) return false;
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

/**
 * @param progress - Installation progress from 0 to 100.
 * @param frames - Frames in the strip.
 * @returns The story frame the installation has reached; the story never runs ahead of the work.
 */
inline double StoryFrame(double progress, int frames) {
    if (frames <= 1) return 0;
    const double last = static_cast<double>(frames - 1);
    const double value = std::clamp(progress, 0.0, 100.0);
    double frame = kBreakpoints[kBreakpointCount - 1].frame;
    for (int index = 1; index < kBreakpointCount; ++index) {
        const Breakpoint& to = kBreakpoints[index];
        if (value > to.progress) continue;
        const Breakpoint& from = kBreakpoints[index - 1];
        const double share = (value - from.progress) / (to.progress - from.progress);
        frame = from.frame + (to.frame - from.frame) * std::clamp(share, 0.0, 1.0);
        break;
    }
    return std::clamp(frame * last / (kStoryFrames - 1), 0.0, last);
}

/** @param frames - Frames in the strip. @returns The first landing frame of that strip. */
inline double ImpactFrame(int frames) {
    return frames <= 1 ? 0 : kImpactFrame * (frames - 1) / (kStoryFrames - 1);
}

/**
 * Draw the slogan under the brand strip.
 * @param reveal - Appearance from 0 (hidden) to 1 (settled); the line rises while it fades in.
 */
inline void DrawSlogan(Gdiplus::Graphics& graphics, ui::Fonts& fonts, const ui::Palette& palette,
                       const std::wstring& text, const ui::RectF& bounds, double reveal) {
    if (text.empty() || reveal <= 0) return;
    const double eased = std::clamp(reveal, 0.0, 1.0);
    const double smooth = eased * eased * (3 - 2 * eased);
    const ui::RectF shifted(bounds.X, bounds.Y + static_cast<ui::REAL>((1 - smooth) * 10), bounds.Width, bounds.Height);
    ui::DrawText(graphics, text, fonts.heading, shifted, ui::WithAlpha(palette.ink, static_cast<int>(std::lround(255 * smooth))),
                 Gdiplus::StringAlignmentCenter, Gdiplus::StringAlignmentCenter);
}

constexpr wchar_t kTileClass[] = L"HarnessInstallerBrand";

struct Tile {
    // Declared first so the strip is released before the scope shuts GDI+ down.
    ui::GdiplusScope gdiplus;
    Sequence sequence;
};

inline LRESULT CALLBACK TileProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* tile = reinterpret_cast<Tile*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        tile = static_cast<Tile*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(tile));
        return 0;
    }
    if (message == WM_ERASEBKGND) return 1;
    if (message == WM_PAINT && tile) {
        PAINTSTRUCT paint{};
        HDC dc = BeginPaint(window, &paint);
        {
            Gdiplus::Graphics graphics(dc);
            graphics.SetInterpolationMode(Gdiplus::InterpolationModeHighQualityBicubic);
            graphics.SetPixelOffsetMode(Gdiplus::PixelOffsetModeHalf);
            RECT client{};
            GetClientRect(window, &client);
            tile->sequence.Draw(graphics, ui::RectF(0, 0, static_cast<ui::REAL>(client.right), static_cast<ui::REAL>(client.bottom)),
                                tile->sequence.Frames() - 1);
        }
        EndPaint(window, &paint);
        return 0;
    }
    if (message == WM_NCDESTROY) delete tile;
    return DefWindowProcW(window, message, wparam, lparam);
}

constexpr wchar_t kSloganClass[] = L"HarnessInstallerSlogan";

struct Slogan {
    // Declared first so the fonts are released before the scope shuts GDI+ down.
    ui::GdiplusScope gdiplus;
    ui::Fonts fonts;
    ui::Palette palette;
    std::wstring text;
};

inline LRESULT CALLBACK SloganProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* slogan = reinterpret_cast<Slogan*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        slogan = static_cast<Slogan*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(slogan));
        return 0;
    }
    if (message == WM_ERASEBKGND) return 1;
    if (message == WM_PAINT && slogan) {
        PAINTSTRUCT paint{};
        HDC dc = BeginPaint(window, &paint);
        {
            Gdiplus::Graphics graphics(dc);
            graphics.SetPixelOffsetMode(Gdiplus::PixelOffsetModeHalf);
            RECT client{};
            GetClientRect(window, &client);
            const ui::RectF bounds(0, 0, static_cast<ui::REAL>(client.right), static_cast<ui::REAL>(client.bottom));
            Gdiplus::SolidBrush background(Gdiplus::Color(slogan->palette.background));
            graphics.FillRectangle(&background, bounds);
            DrawSlogan(graphics, slogan->fonts, slogan->palette, slogan->text, bounds, 1);
        }
        EndPaint(window, &paint);
        return 0;
    }
    if (message == WM_NCDESTROY) delete slogan;
    return DefWindowProcW(window, message, wparam, lparam);
}

}  // namespace brand

/**
 * Show the finished logo over a page. The tile keeps its window for the page's lifetime.
 * @param parent - Page window that owns the tile.
 * @param strip - File path of the story strip.
 * @param columns - Frames per row of the strip.
 * @param frames - Frames in the strip; the last one is the finished logo.
 * @param x - Left edge in 96-DPI logical pixels.
 * @param y - Top edge in 96-DPI logical pixels.
 * @param size - Edge length in 96-DPI logical pixels.
 * @param dpi - DPI of the owning window.
 * @returns The tile window, or null when the strip could not be loaded.
 */
extern "C" __declspec(dllexport) HWND __cdecl InstallerShowBrandTile(HWND parent, LPCWSTR strip, int columns, int frames,
        int x, int y, int size, UINT dpi) {
    HINSTANCE module = GetModuleHandleW(nullptr);
    WNDCLASSW type = {};
    type.lpfnWndProc = brand::TileProc;
    type.hInstance = module;
    type.lpszClassName = brand::kTileClass;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    auto tile = std::make_unique<brand::Tile>();
    if (!tile->gdiplus.Ready() || !tile->sequence.Load(strip, columns, frames)) return nullptr;
    const int edge = MulDiv(size, dpi, 96);
    HWND window = CreateWindowExW(0, brand::kTileClass, L"", WS_CHILD | WS_VISIBLE,
        MulDiv(x, dpi, 96), MulDiv(y, dpi, 96), edge, edge, parent, nullptr, module, tile.get());
    if (!window) return nullptr;
    tile.release();
    return window;
}

/**
 * Show the settled slogan line over a page.
 * @param parent - Page window that owns the line.
 * @param text - Slogan text.
 * @param x - Left edge in 96-DPI logical pixels.
 * @param y - Top edge in 96-DPI logical pixels.
 * @param width - Width in 96-DPI logical pixels.
 * @param height - Height in 96-DPI logical pixels.
 * @param dpi - DPI of the owning window.
 * @param dark - Whether the page uses the dark appearance.
 * @returns The slogan window, or null when it could not be created.
 */
extern "C" __declspec(dllexport) HWND __cdecl InstallerShowBrandSlogan(HWND parent, LPCWSTR text, int x, int y,
        int width, int height, UINT dpi, BOOL dark) {
    if (!text || !*text) return nullptr;
    HINSTANCE module = GetModuleHandleW(nullptr);
    WNDCLASSW type = {};
    type.lpfnWndProc = brand::SloganProc;
    type.hInstance = module;
    type.lpszClassName = brand::kSloganClass;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    auto slogan = std::make_unique<brand::Slogan>();
    if (!slogan->gdiplus.Ready()) return nullptr;
    slogan->palette = ui::ResolvePalette(dark != FALSE);
    slogan->text = text;
    HWND window = CreateWindowExW(0, brand::kSloganClass, L"", WS_CHILD | WS_VISIBLE,
        MulDiv(x, dpi, 96), MulDiv(y, dpi, 96), MulDiv(width, dpi, 96), MulDiv(height, dpi, 96),
        parent, nullptr, module, slogan.get());
    if (!window) return nullptr;
    slogan.release();
    return window;
}
