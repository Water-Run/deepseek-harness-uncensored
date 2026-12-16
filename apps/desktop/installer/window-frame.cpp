// Keeps the DWM frame and shadow while the NSIS page owns the entire client area.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define UNICODE
#include <windows.h>
#include <tlhelp32.h>
#include <objidl.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <gdiplus.h>
#include <propkey.h>
#include <shellapi.h>
#include <shobjidl.h>
#include <wrl/client.h>
#include <new>
#include <algorithm>
#include <memory>
#include <string_view>

#include "ui.h"
#include "restart-banner.h"
#include "restart-status.h"
#include "progress.h"
#include "extract.h"
#include "extract-report.h"
#include "directory-report.h"
#include "uninstall-data.h"
#include "brand.h"
#include "link.h"
#include "close-app.h"
#include "uninstaller-ui.h"

using namespace Gdiplus;

namespace {
using Microsoft::WRL::ComPtr;

struct ShortcutCom {
    const HRESULT result = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    ~ShortcutCom() { if (SUCCEEDED(result)) CoUninitialize(); }
    bool Ready() const { return SUCCEEDED(result) || result == RPC_E_CHANGED_MODE; }
};

bool VersionDigit(wchar_t value) { return value >= L'0' && value <= L'9'; }

std::wstring_view TakeVersionIdentifier(std::wstring_view& version) {
    const auto separator = version.find(L'.');
    const auto identifier = version.substr(0, separator);
    version.remove_prefix(separator == std::wstring_view::npos ? version.size() : separator + 1);
    return identifier;
}

bool ValidVersionIdentifiers(std::wstring_view version, bool core) {
    if (version.empty() || version.back() == L'.') return false;
    unsigned count = 0;
    while (!version.empty()) {
        const auto identifier = TakeVersionIdentifier(version);
        if (identifier.empty()) return false;
        const bool numeric = std::all_of(identifier.begin(), identifier.end(), VersionDigit);
        if (numeric && identifier.size() > 1 && identifier.front() == L'0') return false;
        if (core && !numeric) return false;
        if (!std::all_of(identifier.begin(), identifier.end(), [](wchar_t value) {
            return VersionDigit(value) || (value >= L'A' && value <= L'Z') ||
                (value >= L'a' && value <= L'z') || value == L'-';
        })) return false;
        ++count;
    }
    return !core || count == 3;
}

// Calendar display versions map to the same ordered numeric fields used by the updater.
bool NormalizeInstallerCalendar(std::wstring_view version, std::wstring& normalized) {
    if (std::count(version.begin(), version.end(), L'.') != 3 || version.find(L'-') != std::wstring_view::npos) {
        normalized.assign(version);
        return true;
    }
    unsigned fields[4] = {};
    for (unsigned index = 0; index < 4; ++index) {
        const auto part = TakeVersionIdentifier(version);
        if (part.empty() || part.size() > 5 || !std::all_of(part.begin(), part.end(), VersionDigit)) return false;
        if ((index == 0 && part.size() != 4) || ((index == 1 || index == 2) && part.size() != 2)
            || (index == 3 && part.size() > 1 && part.front() == L'0')) return false;
        for (const auto digit : part) fields[index] = fields[index] * 10 + static_cast<unsigned>(digit - L'0');
    }
    const unsigned year = fields[0], month = fields[1], day = fields[2], sequence = fields[3];
    if (year < 2000 || year > 9999 || month < 1 || month > 12 || sequence > 65535) return false;
    const unsigned days[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    const bool leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    if (day < 1 || day > days[month - 1] + (month == 2 && leap ? 1 : 0)) return false;
    normalized = std::to_wstring(year) + L"." + std::to_wstring(month * 100 + day) + L"." + std::to_wstring(sequence);
    return true;
}

bool ReadInstallerVersion(std::wstring_view version, std::wstring_view& core, std::wstring_view& prerelease) {
    const auto separator = version.find(L'-');
    core = version.substr(0, separator);
    if (separator != std::wstring_view::npos) prerelease = version.substr(separator + 1);
    return ValidVersionIdentifiers(core, true) &&
        (separator == std::wstring_view::npos || ValidVersionIdentifiers(prerelease, false));
}

int CompareVersionIdentifiers(std::wstring_view left, std::wstring_view right) {
    while (!left.empty() && !right.empty()) {
        const auto a = TakeVersionIdentifier(left);
        const auto b = TakeVersionIdentifier(right);
        const bool aNumeric = std::all_of(a.begin(), a.end(), VersionDigit);
        const bool bNumeric = std::all_of(b.begin(), b.end(), VersionDigit);
        if (aNumeric != bNumeric) return aNumeric ? -1 : 1;
        if (aNumeric && a.size() != b.size()) return a.size() < b.size() ? -1 : 1;
        const int comparison = a.compare(b);
        if (comparison != 0) return comparison;
    }
    if (left.empty() == right.empty()) return 0;
    return left.empty() ? -1 : 1;
}
}

// Calendar display versions normalize before SemVer comparison; build metadata is excluded.
// Returns 0 for an equal or newer candidate, 1 for a downgrade, and -1 for an invalid version.
extern "C" __declspec(dllexport) int __cdecl InstallerCheckVersion(LPCWSTR installed, LPCWSTR candidate) {
    if (!installed || !candidate) return -1;
    std::wstring normalizedInstalled, normalizedCandidate;
    if (!NormalizeInstallerCalendar(installed, normalizedInstalled) || !NormalizeInstallerCalendar(candidate, normalizedCandidate)) return -1;
    std::wstring_view installedCore, installedPrerelease, candidateCore, candidatePrerelease;
    if (!ReadInstallerVersion(normalizedInstalled, installedCore, installedPrerelease) ||
        !ReadInstallerVersion(normalizedCandidate, candidateCore, candidatePrerelease)) return -1;
    const int core = CompareVersionIdentifiers(installedCore, candidateCore);
    if (core != 0) return core > 0 ? 1 : 0;
    if (installedPrerelease.empty() != candidatePrerelease.empty()) return installedPrerelease.empty() ? 1 : 0;
    return CompareVersionIdentifiers(installedPrerelease, candidatePrerelease) > 0 ? 1 : 0;
}

// Save the application identity on an existing shortcut without changing its target or arguments.
extern "C" __declspec(dllexport) HRESULT __cdecl InstallerSetShortcutAppId(LPCWSTR path, LPCWSTR appId) {
    if (!path || !*path || !appId || !*appId) return E_INVALIDARG;
    const ShortcutCom com;
    if (!com.Ready()) return com.result;
    ComPtr<IShellLinkW> link;
    HRESULT result = CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(link.GetAddressOf()));
    if (FAILED(result)) return result;
    ComPtr<IPersistFile> file;
    result = link.As(&file);
    if (FAILED(result)) return result;
    result = file->Load(path, STGM_READWRITE);
    if (FAILED(result)) return result;
    ComPtr<IPropertyStore> properties;
    result = link.As(&properties);
    if (FAILED(result)) return result;
    PROPVARIANT value{};
    value.vt = VT_LPWSTR;
    value.pwszVal = const_cast<PWSTR>(appId);
    result = properties->SetValue(PKEY_AppUserModel_ID, value);
    if (FAILED(result)) return result;
    result = properties->Commit();
    if (FAILED(result)) return result;
    return file->Save(path, TRUE);
}

// Ask the shell to unpin the installer's shortcut before it is renamed or deleted.
extern "C" __declspec(dllexport) void __cdecl InstallerUnpinShortcut(LPCWSTR path) {
    if (!path || !*path) return;
    const ShortcutCom com;
    if (!com.Ready()) return;
    ComPtr<IShellItem> item;
    if (FAILED(SHCreateItemFromParsingName(path, nullptr, IID_PPV_ARGS(item.GetAddressOf())))) return;
    ComPtr<IStartMenuPinnedList> pins;
    if (SUCCEEDED(CoCreateInstance(CLSID_StartMenuPin, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(pins.GetAddressOf())))) {
        pins->RemoveFromList(item.Get());
    }
}

// Remove the uninstalling application's automatic and custom Jump List entries independently.
extern "C" __declspec(dllexport) void __cdecl InstallerClearJumpList(LPCWSTR appId) {
    if (!appId || !*appId) return;
    const ShortcutCom com;
    if (!com.Ready()) return;
    ComPtr<IApplicationDestinations> automatic;
    if (SUCCEEDED(CoCreateInstance(CLSID_ApplicationDestinations, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(automatic.GetAddressOf())))
        && SUCCEEDED(automatic->SetAppID(appId))) {
        automatic->RemoveAllDestinations();
    }
    ComPtr<ICustomDestinationList> custom;
    if (SUCCEEDED(CoCreateInstance(CLSID_DestinationList, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(custom.GetAddressOf())))) {
        custom->DeleteList(appId);
    }
}

// Returns whether the UTF-8 report was saved; failure still presents the original error unless silent.
extern "C" __declspec(dllexport) int __cdecl InstallerReportDirectoryFailure(
    HWND parent, DWORD error, LPCWSTR source, LPCWSTR destination, DWORD restoreError, LPCWSTR backup,
    LPCWSTR log, LPCWSTR reportPath, int show, LPCWSTR title, LPCWSTR heading, LPCWSTR hint, LPCWSTR copy,
    LPCWSTR expand, LPCWSTR collapse, LPCWSTR savedFormat, LPCWSTR unsaved, LPCWSTR copied) {
    try {
        const std::wstring report = directory_report::Compose(error, source, destination, restoreError, backup, extract_report::ReadOutput(log));
        const bool saved = extract_report::WriteUtf8(reportPath, report);
        if (show) {
            std::wstring footer = saved ? savedFormat : unsaved;
            const auto placeholder = footer.find(L"%s");
            if (saved && placeholder != std::wstring::npos) footer.replace(placeholder, 2, reportPath);
            const extract_report::DialogStrings strings{title, heading, copy, expand, collapse, footer.c_str(), copied};
            const std::wstring content = directory_report::Content(error, hint, restoreError, backup);
            extract_report::Show(parent, content, extract_report::BoundedExcerpt(extract_report::Lines(extract_report::Trim(report))), report, strings);
        }
        return saved ? 1 : 0;
    } catch (const std::bad_alloc&) {
        if (show) MessageBoxW(parent, hint, heading, MB_OK | MB_ICONEXCLAMATION);
        return 0;
    }
}

// Saves the extraction failure report and, unless silent, presents its headline with a copy action.
// Returns 1 when the report file was written and 0 otherwise; the dialog outcome never fails the caller.
extern "C" __declspec(dllexport) int __cdecl InstallerReportExtractFailure(
    HWND parent, int code, LPCWSTR archive, LPCWSTR destination, LPCWSTR log, LPCWSTR reportPath, int show,
    LPCWSTR title, LPCWSTR heading, LPCWSTR hint, LPCWSTR copy, LPCWSTR expand, LPCWSTR collapse, LPCWSTR savedFormat, LPCWSTR unsaved, LPCWSTR copied) {
    try {
        const std::wstring output = extract_report::ReadOutput(log);
        const std::wstring report = extract_report::Compose(code, archive, destination, output,
            extract_report::Timestamp(), extract_report::WindowsVersion());
        const bool saved = extract_report::WriteUtf8(reportPath, report);
        if (show) {
            std::wstring footer = saved ? savedFormat : unsaved;
            const auto placeholder = footer.find(L"%s");
            if (saved && placeholder != std::wstring::npos) footer.replace(placeholder, 2, reportPath);
            const extract_report::DialogStrings strings{title, heading, copy, expand, collapse, footer.c_str(), copied};
            const std::wstring content = extract_report::Headline(code, output, archive) + L"\r\n\r\n" + hint;
            extract_report::Show(parent, content, extract_report::Excerpt(report), report, strings);
        }
        return saved ? 1 : 0;
    } catch (const std::bad_alloc&) {
        return 0;
    }
}

// Require a standalone cleanup argument. A value embedded in another argument cannot authorize removal.
extern "C" __declspec(dllexport) int __cdecl UninstallDeleteAppDataRequested() {
    int count = 0;
    LPWSTR* arguments = CommandLineToArgvW(GetCommandLineW(), &count);
    if (arguments == nullptr) return 0;
    bool requested = false;
    for (int index = 1; index < count; ++index) {
        if (lstrcmpiW(arguments[index], L"/DELETE_APP_DATA=1") == 0) requested = true;
    }
    LocalFree(arguments);
    return requested ? 1 : 0;
}

// Returns a Win32 error code; no cleanup request may traverse a linked root or touch the protected root.
extern "C" __declspec(dllexport) DWORD __cdecl UninstallRemoveDataV2(LPCWSTR path, LPCWSTR installation, LPCWSTR protectedRoot, LPCWSTR officialRoot) {
    return uninstall_data::Remove(path, installation, protectedRoot, officialRoot);
}

// Returns a Win32 error code; only ordinary empty directories strictly below the stop directory are removed.
extern "C" __declspec(dllexport) DWORD __cdecl UninstallRemoveEmptyParents(LPCWSTR path, LPCWSTR stop) {
    return uninstall_data::RemoveEmptyParents(path, stop);
}

// Match the affected executable, not another user's or directory's same-named application.
// Returns 0 while running, 1 when absent, and -1 if the process list cannot be read.
extern "C" __declspec(dllexport) int __cdecl InstallerFindProcess(LPCWSTR executable) {
    const close_app::ProcessQuery query = close_app::Find(executable);
    if (query.failed) return -1;
    return query.ids.empty() ? 1 : 0;
}

#include "install-path.h"

#pragma comment(lib, "msimg32.lib")

// Keep the old page until the progress surface can replace it at the same DPI.
extern "C" __declspec(dllexport) void __cdecl InstallerCaptureWelcome(HWND parent, HWND dialog) {
    if (auto previous = RemovePropW(parent, L"HarnessInstaller.Cover")) DeleteObject(previous);
    RECT size{};
    if (!GetClientRect(dialog, &size)) return;
    HDC screen = GetDC(dialog);
    if (!screen) return;
    HDC dc = CreateCompatibleDC(screen);
    HBITMAP image = CreateCompatibleBitmap(screen, size.right, size.bottom);
    ReleaseDC(dialog, screen);
    if (dc && image) {
        const auto old = SelectObject(dc, image);
        const BOOL painted = PrintWindow(dialog, dc, PW_CLIENTONLY);
        SelectObject(dc, old);
        if (painted && SetPropW(parent, L"HarnessInstaller.Cover", image)) image = nullptr;
    }
    if (dc) DeleteDC(dc);
    if (image) DeleteObject(image);
}

struct ProgressPage {
    // Declared first so every GDI+ member below is released before the scope shuts GDI+ down.
    ui::GdiplusScope gdiplus;
    InstallProgress progress{GetTickCount64()};
    ui::Fonts fonts;
    ui::Palette palette;
    UINT dpi = 96;
    ui::Surface surface;
    brand::Sequence story;
    brand::Copy copy;
    ULONGLONG started = 0;
    const std::uint32_t seed = GetTickCount() ^ GetCurrentProcessId();
    HBITMAP cover = nullptr;
    bool fromWelcome = false;
    ~ProgressPage() { if (cover) DeleteObject(cover); }
    UINT pressedCommand = 0;
    UINT hoveredCommand = 0;
    WCHAR captions[5][128] = {};
    std::wstring failure;
};

// A soft edge travels from the whale to the right. Each frame is composed offscreen.
static void RevealProgress(ProgressPage& page, ULONGLONG elapsed) {
    if (!page.cover) return;
    if (elapsed >= ink::revealMs || page.progress.failed || page.progress.succeeded) {
        DeleteObject(page.cover);
        page.cover = nullptr;
        return;
    }
    HDC target = page.surface.Device();
    HDC source = CreateCompatibleDC(target);
    if (!source) return;
    const auto old = SelectObject(source, page.cover);
    const int start = MulDiv(brand::kPanel, page.dpi, 96);
    const int width = page.surface.Width(), height = page.surface.Height();
    const double t = ink::Ease(static_cast<double>(elapsed) / ink::revealMs);
    const double feather = (width - start) * .34;
    const double front = start - feather + (width - start + feather) * t;
    for (int x = start; x < width; x += 3) {
        const int count = std::min(3, width - x);
        const BYTE alpha = static_cast<BYTE>(std::lround(255. * ink::Ease((x - front) / feather)));
        if (alpha == 0) continue;
        if (alpha == 255) {
            BitBlt(target, x, 0, width - x, height, source, x, 0, SRCCOPY);
            break;
        }
        // Keep the old folder label and new percentage from being superimposed.
        const double weight = ink::Ease((x - front) / feather);
        const BYTE oldText = static_cast<BYTE>(std::lround(255. * ink::Ease((weight - .5) * 2.)));
        if (oldText) {
            const RECT band{x, 0, x + count, height};
            SetDCBrushColor(target, ui::ToColorRef(page.palette.background));
            FillRect(target, &band, static_cast<HBRUSH>(GetStockObject(DC_BRUSH)));
            AlphaBlend(target, x, 0, count, height, source, x, 0, count, height, {AC_SRC_OVER, 0, oldText, 0});
        } else {
            const BYTE fade = static_cast<BYTE>(std::lround(255. * ink::Ease(weight * 2.)));
            // The outer margin contains only the opening page's solid background.
            AlphaBlend(target, x, 0, count, height, source, width - 2, 0, 1, height, {AC_SRC_OVER, 0, fade, 0});
        }
    }
    SelectObject(source, old);
    DeleteDC(source);
}

// Collision timing can vary without changing the work reported by the installer.
static void PaintProgressPage(HWND window, ProgressPage* page, const ink::Scene& scene) {
    const auto& copy = page->copy;
    const auto& palette = page->palette;
    const double shade = scene.shade;
    const bool dark = shade > .56;
    auto paper = ui::ResolvePalette(dark);
    paper.background = brand::Grey(255, shade);
    if (!dark && shade > .1) paper.secondary = 0xff202020;
    const double fraction = page->progress.value / 100.0;
    const int percent = static_cast<int>(page->progress.value);
    WCHAR caption[160] = {};
    wsprintfW(caption, page->captions[page->progress.CaptionStage()], percent);
    SetWindowTextW(window, page->progress.failed ? page->failure.c_str() : caption);
    {
        Graphics graphics(page->surface.Target());
        graphics.ScaleTransform(page->dpi / 96.0f, page->dpi / 96.0f);
        ui::Prepare(graphics);
        graphics.SetInterpolationMode(InterpolationModeHighQualityBicubic);
        graphics.Clear(Color(paper.background));
        brand::DrawIdentity(graphics, page->fonts, page->story, copy, page->progress.Frame(page->story.Frames()), shade, &scene);
        graphics.TranslateTransform(brand::kPanel + brand::kInset, 54);
        brand::DrawDetails(graphics, page->fonts, paper, copy);
        WCHAR counter[12] = {};
        wsprintfW(counter, L"%d%%", percent);
        Font number(&page->fonts.family, 54, FontStyleBold, UnitPixel);
        ui::DrawText(graphics, counter, number, RectF(0, 211, 390, 92), paper.ink);
        ui::PaintBar(graphics, RectF(3, 312, 388, 5), paper.track, paper.ink, fraction);
        ui::DrawText(graphics, page->progress.failed ? page->failure : caption, page->fonts.body,
                     RectF(2, 338, 390, 84), paper.ink);
    }
    Graphics graphics(page->surface.Target());
    graphics.ScaleTransform(page->dpi / 96.0f, page->dpi / 96.0f);
    ui::Prepare(graphics);
    const auto captionPalette = page->fromWelcome || shade > .001 ? paper : palette;
    SolidBrush plate(Color(captionPalette.background));
    graphics.FillRectangle(&plate, brand::kWidth - 96, 0, 96, 48);
    ui::PaintCaptionButtons(graphics, captionPalette, brand::kWidth, captionPalette.background, captionPalette.ink,
                            page->hoveredCommand, page->pressedCommand);
}

static LRESULT CALLBACK ProgressProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    auto* page = reinterpret_cast<ProgressPage*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_CREATE) {
        page = static_cast<ProgressPage*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(page));
        SetTimer(window, 1, 32, nullptr);
    }
    if (message == WM_ERASEBKGND) return 1;
    if (message == WM_TIMER) { InvalidateRect(window, nullptr, FALSE); return 0; }
    if (message == WM_MOUSEMOVE && page) {
        TRACKMOUSEEVENT tracking{sizeof(tracking), TME_LEAVE, window, 0};
        TrackMouseEvent(&tracking);
        const UINT hovered = ui::CaptionCommand(brand::kWidth, page->dpi, lparam);
        if (page->hoveredCommand != hovered) {
            page->hoveredCommand = hovered;
            const RECT bounds = ui::CaptionBounds(brand::kWidth, page->dpi);
            InvalidateRect(window, &bounds, FALSE);
        }
        return 0;
    }
    if (message == WM_MOUSELEAVE && page) {
        page->hoveredCommand = 0;
        const RECT bounds = ui::CaptionBounds(brand::kWidth, page->dpi);
        InvalidateRect(window, &bounds, FALSE);
        return 0;
    }
    if (message == WM_LBUTTONDOWN && page) {
        const int x = static_cast<short>(LOWORD(lparam));
        const int y = static_cast<short>(HIWORD(lparam));
        page->pressedCommand = ui::CaptionCommand(brand::kWidth, page->dpi, lparam);
        if (page->pressedCommand) {
            page->hoveredCommand = page->pressedCommand;
            SetCapture(window);
            const RECT bounds = ui::CaptionBounds(brand::kWidth, page->dpi);
            InvalidateRect(window, &bounds, FALSE);
        }
        else if (x >= 0 && x < MulDiv(504, page->dpi, 96) && y >= 0 && y < MulDiv(48, page->dpi, 96)) {
            HWND parent = GetParent(window);
            ReleaseCapture(); SendMessageW(parent, WM_NCLBUTTONDOWN, HTCAPTION, 0);
        }
        return 0;
    }
    if (message == WM_LBUTTONUP && page) {
        const UINT command = page->pressedCommand;
        page->pressedCommand = 0;
        page->hoveredCommand = ui::CaptionCommand(brand::kWidth, page->dpi, lparam);
        const RECT bounds = ui::CaptionBounds(brand::kWidth, page->dpi);
        InvalidateRect(window, &bounds, FALSE);
        const bool activate = command && GetCapture() == window && ui::CaptionCommand(brand::kWidth, page->dpi, lparam) == command;
        if (GetCapture() == window) ReleaseCapture();
        if (activate) {
            if (command == SC_CLOSE) PostMessageW(GetParent(window), WM_CLOSE, 0, 0);
            else ShowWindow(GetParent(window), SW_MINIMIZE);
        }
        return 0;
    }
    if ((message == WM_CAPTURECHANGED || message == WM_CANCELMODE) && page) {
        page->pressedCommand = 0;
        const RECT bounds = ui::CaptionBounds(brand::kWidth, page->dpi);
        InvalidateRect(window, &bounds, FALSE);
        if (message == WM_CANCELMODE && GetCapture() == window) ReleaseCapture();
        return 0;
    }
    if ((message == WM_PAINT || message == WM_PRINTCLIENT) && page) {
        PAINTSTRUCT paint = {};
        const bool printing = message == WM_PRINTCLIENT;
        HDC dc = printing ? reinterpret_cast<HDC>(wparam) : BeginPaint(window, &paint);
        if (printing) GetClientRect(window, &paint.rcPaint);
        const int stage = static_cast<int>(reinterpret_cast<INT_PTR>(GetPropW(GetParent(window), L"HarnessInstaller.Stage")));
        const double fraction = reinterpret_cast<UINT_PTR>(GetPropW(GetParent(window), L"HarnessInstaller.ExtractProgress")) / 100.0;
        const ULONGLONG now = GetTickCount64();
        if (!page->started) page->started = now;
        if (GetPropW(GetParent(window), L"HarnessInstaller.Failed")) {
            page->progress.Fail(now);
            if (page->progress.failed) page->copy.heading = L"DSHU";
        }
        page->progress.Advance(stage, fraction, now);
        const auto scene = ink::At(page->progress, now - page->started, now, page->seed);
        PaintProgressPage(window, page, scene);
        RevealProgress(*page, now - page->started);
        page->surface.Present(dc, paint.rcPaint);
        if (!printing) EndPaint(window, &paint);
        SetPropW(GetParent(window), L"HarnessInstaller.BrandFrame",
                 reinterpret_cast<HANDLE>(static_cast<INT_PTR>(page->progress.Frame(page->story.Frames()))));
        if (page->progress.failed && scene.shade == 0. && scene.stain == 0. && scene.drops[0].along == 0.)
            SetPropW(GetParent(window), L"HarnessInstaller.InkRejected", reinterpret_cast<HANDLE>(1));
        if (page->progress.value == 100) SetPropW(GetParent(window), L"HarnessInstaller.CompletedPercent", reinterpret_cast<HANDLE>(100));
        return 0;
    }
    if (message == WM_NCDESTROY && page) {
        KillTimer(window, 1);
        delete page;
    }
    return DefWindowProcW(window, message, wparam, lparam);
}

// Runs on the NSIS UI thread; the stock installation section runs on its worker.
// Caption colors are opaque ARGB from NSIS; failure preserves the stock page's visibility.
extern "C" __declspec(dllexport) HWND __cdecl InstallerShowProgress(HWND parent, HWND source,
        BOOL dark, UINT dpi, ARGB controlHover, ARGB controlPressed, const WCHAR* strip,
        int columns, int frames, const WCHAR* slogan, const WCHAR* preparing, const WCHAR* extracting,
        const WCHAR* copying, const WCHAR* registering, const WCHAR* cleaning,
        const WCHAR* version, const WCHAR* kernel, const WCHAR* purge, const WCHAR* heading, const WCHAR* label, const WCHAR* failure) {
    HINSTANCE module = GetModuleHandleW(nullptr);
    WNDCLASSW type = {};
    type.lpfnWndProc = ProgressProc;
    type.hInstance = module;
    type.lpszClassName = L"HarnessInstallerProgress";
    type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&type);
    auto page = std::make_unique<ProgressPage>();
    page->cover = static_cast<HBITMAP>(RemovePropW(parent, L"HarnessInstaller.Cover"));
    page->fromWelcome = page->cover != nullptr;
    if (!page->gdiplus.Ready()) return nullptr;
    page->palette = ui::ResolvePalette(dark != FALSE);
    page->palette.controlHover = controlHover;
    page->palette.controlPressed = controlPressed;
    page->dpi = dpi;
    const WCHAR* captions[] = {preparing, extracting, copying, registering, cleaning};
    for (int index = 0; index < 5; ++index) lstrcpynW(page->captions[index], captions[index], 128);
    const int width = MulDiv(brand::kWidth, dpi, 96), height = MulDiv(brand::kHeight, dpi, 96);
    if (!page->story.Load(strip, columns, frames)) return nullptr;
    page->copy = {version, kernel, purge, heading, label, slogan};
    page->failure = failure;
    if (!page->surface.Create(width, height)) return nullptr;
    HWND window = CreateWindowExW(0, type.lpszClassName, L"", WS_CHILD,
        0, 0, width, height, parent, nullptr, module, page.get());
    if (!window) return nullptr;
    // The window owns the page from here; WM_NCDESTROY releases it.
    page.release();
    // Keep the stock page available until the replacement is fully constructed.
    HWND stockPage = GetParent(source);
    if (!ui::KeepPageHidden(stockPage)) {
        DestroyWindow(window);
        return nullptr;
    }
    ShowWindow(stockPage, SW_HIDE);
    ShowWindow(window, SW_SHOW);
    return window;
}

// NSIS has already reported success. Pump the UI for the bounded final animation,
// including a painted 100% frame, before constructing the interactive finish page.
extern "C" __declspec(dllexport) BOOL __cdecl InstallerFinishProgress(HWND window) {
    auto* page = reinterpret_cast<ProgressPage*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (!page || page->progress.failed || GetPropW(GetParent(window), L"HarnessInstaller.Failed")) return FALSE;
    const ULONGLONG now = GetTickCount64();
    if (!page->started) page->started = now;
    const ULONGLONG closing = page->cover ? std::max(now, page->started + ink::revealMs) : now;
    SetPropW(GetParent(window), L"HarnessInstaller.Succeeded", reinterpret_cast<HANDLE>(1));
    while (IsWindow(window) && GetTickCount64() < closing + 750) {
        if (!page->progress.succeeded && GetTickCount64() >= closing) page->progress.Complete(closing);
        MSG message;
        if (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            if (message.message == WM_QUIT) { PostQuitMessage(static_cast<int>(message.wParam)); return FALSE; }
            TranslateMessage(&message);
            DispatchMessageW(&message);
        } else {
            MsgWaitForMultipleObjectsEx(0, nullptr, 16, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
        }
    }
    if (!IsWindow(window)) return FALSE;
    if (!page->progress.succeeded) page->progress.Complete(closing);
    InvalidateRect(window, nullptr, FALSE);
    UpdateWindow(window);
    return TRUE;
}

extern "C" __declspec(dllexport) HRESULT __cdecl InstallerApplyFrame(HWND window) {
    // NSIS may release its DLL reference before the window receives WM_NCDESTROY.
    HMODULE module = nullptr;
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_PIN | GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS,
                           reinterpret_cast<LPCWSTR>(&ui::FrameProc), &module)) return E_FAIL;
    if (!SetWindowSubclass(window, ui::FrameProc, 1, 0)) return E_FAIL;
    const int stockControls[] = {1, 2, 3, 1028, 1256, 1034, 1035, 1036, 1037, 1038, 1039};
    for (int id : stockControls) {
        HWND child = GetDlgItem(window, id);
        if (child) {
            if (!ui::KeepPageHidden(child)) return E_FAIL;
            ShowWindow(child, SW_HIDE);
        }
    }
    return ui::ApplyDwmFrame(window);
}

// Present the first interactive page after resource preparation without keeping the installer topmost.
extern "C" __declspec(dllexport) BOOL __cdecl InstallerPresentWelcome(HWND window) {
    if (!IsWindowVisible(window)) return FALSE;
    if (!SetWindowPos(window, HWND_TOP, 0, 0, 0, 0,
                      SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)) return FALSE;
    if (GetForegroundWindow() != window) {
        FLASHWINFO flash = {sizeof(flash), window, FLASHW_TRAY | FLASHW_TIMERNOFG, 0, 0};
        FlashWindowEx(&flash);
    }
    SetPropW(window, L"HarnessInstaller.Presented", reinterpret_cast<HANDLE>(1));
    return TRUE;
}
