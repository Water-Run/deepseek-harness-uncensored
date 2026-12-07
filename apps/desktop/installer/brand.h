// The installer tile: the DeepSeek blue gradient darkens into the product's black tile along a soft diagonal front.
#pragma once
#include <windows.h>
#include <gdiplus.h>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <memory>
#include <vector>
#include "ui.h"

namespace brand {

// Width of the transition band as a share of the tile's diagonal.
constexpr double kSoftness = 0.5;
// Brightness added where the two appearances meet, as a share of full white.
constexpr double kSheen = 0.09;

/**
 * The blue and black tiles share one geometry; each frame blends them per pixel so the darkening
 * sweeps from the top-left corner to the bottom-right corner with a gradient edge.
 */
class Darken {
public:
    Darken() = default;
    Darken(const Darken&) = delete;
    Darken& operator=(const Darken&) = delete;

    /**
     * Load both tiles from files. A missing tile falls back to the other one.
     * @param lightPath - Tile in the DeepSeek blue gradient.
     * @param darkPath - Tile in the product's black gradient.
     * @returns Whether at least one tile was loaded.
     */
    bool Load(LPCWSTR lightPath, LPCWSTR darkPath) {
        std::unique_ptr<Gdiplus::Bitmap> light(lightPath ? Gdiplus::Bitmap::FromFile(lightPath) : nullptr);
        std::unique_ptr<Gdiplus::Bitmap> dark(darkPath ? Gdiplus::Bitmap::FromFile(darkPath) : nullptr);
        const bool hasLight = light && light->GetLastStatus() == Gdiplus::Ok;
        const bool hasDark = dark && dark->GetLastStatus() == Gdiplus::Ok;
        if (!hasLight && !hasDark) return false;
        // A missing tile falls back to the other one, which then stands in for both appearances.
        Gdiplus::Bitmap* lightSource = hasLight ? light.get() : dark.get();
        Gdiplus::Bitmap* darkSource = hasDark ? dark.get() : light.get();
        const int width = static_cast<int>(lightSource->GetWidth()), height = static_cast<int>(lightSource->GetHeight());
        if (width <= 0 || height <= 0 || static_cast<int>(darkSource->GetWidth()) != width ||
            static_cast<int>(darkSource->GetHeight()) != height) return false;
        const Gdiplus::Rect bounds(0, 0, width, height);
        std::unique_ptr<Gdiplus::Bitmap> lightPre(lightSource->Clone(bounds, PixelFormat32bppPARGB));
        std::unique_ptr<Gdiplus::Bitmap> darkPre(darkSource->Clone(bounds, PixelFormat32bppPARGB));
        const size_t bytes = static_cast<size_t>(width) * height * 4;
        std::vector<BYTE> lightPixels(bytes), darkPixels(bytes);
        if (!lightPre || !darkPre || !Read(*lightPre, lightPixels) || !Read(*darkPre, darkPixels)) return false;
        std::vector<BYTE> output(bytes);
        auto composed = std::make_unique<Gdiplus::Bitmap>(width, height, width * 4, PixelFormat32bppPARGB, output.data());
        if (!composed || composed->GetLastStatus() != Gdiplus::Ok) return false;
        light_ = std::move(lightPixels);
        dark_ = std::move(darkPixels);
        pixels_ = std::move(output);
        composed_ = std::move(composed);
        width_ = width;
        height_ = height;
        Compose(0);
        return true;
    }

    /** @returns Whether a composed tile is available. */
    bool Ready() const { return composed_ != nullptr; }
    /** @returns The tile width in source pixels. */
    int Width() const { return width_; }
    /** @returns The tile height in source pixels. */
    int Height() const { return height_; }

    /**
     * @param progress - Darkening progress from 0 (blue) to 1 (black).
     * @param x - Pixel column.
     * @param y - Pixel row.
     * @param width - Tile width in pixels.
     * @param height - Tile height in pixels.
     * @returns How far this pixel has darkened, from 0 to 1.
     */
    static double Share(double progress, int x, int y, int width, int height) {
        const double along = static_cast<double>(x + y) / std::max(1, width + height - 2);
        const double edge = (std::clamp(progress, 0.0, 1.0) * (1 + kSoftness) - along) / kSoftness;
        const double clamped = std::clamp(edge, 0.0, 1.0);
        return clamped * clamped * (3 - 2 * clamped);
    }

    /** @param progress - Darkening progress from 0 (blue) to 1 (black). */
    void Compose(double progress) {
        if (!composed_) return;
        const double value = std::clamp(progress, 0.0, 1.0);
        const size_t stride = static_cast<size_t>(width_) * 4;
        for (int y = 0; y < height_; ++y) {
            const BYTE* light = light_.data() + static_cast<size_t>(y) * stride;
            const BYTE* dark = dark_.data() + static_cast<size_t>(y) * stride;
            BYTE* out = pixels_.data() + static_cast<size_t>(y) * stride;
            for (int x = 0; x < width_; ++x, light += 4, dark += 4, out += 4) {
                const double share = Share(value, x, y, width_, height_);
                const double sheen = kSheen * 4 * share * (1 - share);
                for (int channel = 0; channel < 3; ++channel) {
                    const double blended = light[channel] + (dark[channel] - light[channel]) * share + sheen * light[3];
                    out[channel] = static_cast<BYTE>(std::lround(std::min(255.0, blended)));
                }
                out[3] = static_cast<BYTE>(std::lround(light[3] + (dark[3] - light[3]) * share));
            }
        }
    }

    /** @param graphics - Destination graphics. @param destination - Rectangle in the graphics' current units. */
    void Draw(Gdiplus::Graphics& graphics, const ui::RectF& destination) const {
        if (!composed_) return;
        Gdiplus::ImageAttributes attributes;
        attributes.SetWrapMode(Gdiplus::WrapModeTileFlipXY);
        graphics.DrawImage(composed_.get(), destination, 0, 0, static_cast<ui::REAL>(width_), static_cast<ui::REAL>(height_),
                           Gdiplus::UnitPixel, &attributes);
    }

private:
    static bool Read(Gdiplus::Bitmap& bitmap, std::vector<BYTE>& pixels) {
        const int width = bitmap.GetWidth(), height = bitmap.GetHeight();
        Gdiplus::Rect bounds(0, 0, width, height);
        Gdiplus::BitmapData data{};
        if (bitmap.LockBits(&bounds, Gdiplus::ImageLockModeRead, PixelFormat32bppPARGB, &data) != Gdiplus::Ok) return false;
        const size_t stride = static_cast<size_t>(width) * 4;
        for (int y = 0; y < height; ++y) {
            std::memcpy(pixels.data() + static_cast<size_t>(y) * stride,
                        static_cast<const BYTE*>(data.Scan0) + static_cast<ptrdiff_t>(y) * data.Stride, stride);
        }
        bitmap.UnlockBits(&data);
        return true;
    }

    std::vector<BYTE> light_, dark_, pixels_;
    std::unique_ptr<Gdiplus::Bitmap> composed_;
    int width_ = 0, height_ = 0;
};

/** @param time - Linear time from 0 to 1. @returns The eased position of the darkening front. */
inline double Ease(double time) {
    const double t = std::clamp(time, 0.0, 1.0);
    return t < 0.5 ? 4 * t * t * t : 1 - std::pow(-2 * t + 2, 3) / 2;
}

constexpr wchar_t kTileClass[] = L"HarnessInstallerBrand";

struct Tile {
    // Declared first so the composed tile is released before the scope shuts GDI+ down.
    ui::GdiplusScope gdiplus;
    Darken darken;
    UINT dpi;
    double from;
    double to;
    UINT duration;
    ULONGLONG started;
};

inline void PaintTileProgress(HWND window, Tile* tile, double progress) {
    tile->darken.Compose(progress);
    SetPropW(window, L"HarnessInstaller.BrandProgress", reinterpret_cast<HANDLE>(static_cast<INT_PTR>(std::lround(progress * 1000))));
    InvalidateRect(window, nullptr, FALSE);
}

inline LRESULT CALLBACK TileProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* tile = reinterpret_cast<Tile*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        tile = static_cast<Tile*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(tile));
        tile->started = GetTickCount64();
        PaintTileProgress(window, tile, tile->duration > 0 ? tile->from : tile->to);
        if (tile->duration > 0) SetTimer(window, 1, 16, nullptr);
        return 0;
    }
    if (message == WM_ERASEBKGND) return 1;
    if (message == WM_TIMER && tile) {
        const double time = static_cast<double>(GetTickCount64() - tile->started) / tile->duration;
        if (time >= 1) KillTimer(window, 1);
        PaintTileProgress(window, tile, tile->from + (tile->to - tile->from) * Ease(time));
        return 0;
    }
    if (message == WM_PAINT && tile) {
        PAINTSTRUCT paint{};
        HDC dc = BeginPaint(window, &paint);
        {
            Gdiplus::Graphics graphics(dc);
            graphics.SetInterpolationMode(Gdiplus::InterpolationModeHighQualityBicubic);
            graphics.SetPixelOffsetMode(Gdiplus::PixelOffsetModeHalf);
            RECT client{};
            GetClientRect(window, &client);
            tile->darken.Draw(graphics, ui::RectF(0, 0, static_cast<ui::REAL>(client.right), static_cast<ui::REAL>(client.bottom)));
        }
        EndPaint(window, &paint);
        return 0;
    }
    if (message == WM_NCDESTROY) {
        KillTimer(window, 1);
        RemovePropW(window, L"HarnessInstaller.BrandProgress");
        delete tile;
    }
    return DefWindowProcW(window, message, wparam, lparam);
}

}  // namespace brand

/**
 * Show the animated tile over a page. The tile keeps its window for the page's lifetime and leaves
 * it at the destination appearance.
 * @param parent - Page window that owns the tile.
 * @param light - File path of the blue tile.
 * @param dark - File path of the black tile.
 * @param x - Left edge in 96-DPI logical pixels.
 * @param y - Top edge in 96-DPI logical pixels.
 * @param size - Edge length in 96-DPI logical pixels.
 * @param dpi - DPI of the owning window.
 * @param fromPermille - Starting darkening progress from 0 (blue) to 1000 (black).
 * @param toPermille - Final darkening progress from 0 (blue) to 1000 (black).
 * @param durationMs - Animation length; zero shows the final appearance immediately.
 * @returns The tile window, or null when neither tile could be loaded.
 */
extern "C" __declspec(dllexport) HWND __cdecl InstallerShowBrandTile(HWND parent, LPCWSTR light, LPCWSTR dark,
        int x, int y, int size, UINT dpi, int fromPermille, int toPermille, UINT durationMs) {
    HINSTANCE module = GetModuleHandleW(nullptr);
    WNDCLASSW type = {};
    type.lpfnWndProc = brand::TileProc;
    type.hInstance = module;
    type.lpszClassName = brand::kTileClass;
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    auto tile = std::make_unique<brand::Tile>();
    if (!tile->gdiplus.Ready() || !tile->darken.Load(light, dark)) return nullptr;
    tile->dpi = dpi;
    tile->from = std::clamp(fromPermille, 0, 1000) / 1000.0;
    tile->to = std::clamp(toPermille, 0, 1000) / 1000.0;
    tile->duration = durationMs;
    const int edge = MulDiv(size, dpi, 96);
    HWND window = CreateWindowExW(0, brand::kTileClass, L"", WS_CHILD | WS_VISIBLE,
        MulDiv(x, dpi, 96), MulDiv(y, dpi, 96), edge, edge, parent, nullptr, module, tile.get());
    if (!window) return nullptr;
    tile.release();
    return window;
}
