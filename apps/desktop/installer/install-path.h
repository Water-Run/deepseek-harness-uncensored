// The edit owns the complete path. Abbreviation only applies to its unfocused paint.
struct InstallPathView {
    HWND action = nullptr;
    HWND tooltip = nullptr;
    ui::Palette palette;
    TOOLINFOW tool{};
    WCHAR path[1024]{};

    void Update(HWND edit) {
        GetWindowTextW(edit, path, ARRAYSIZE(path));
        SendMessageW(tooltip, TTM_UPDATETIPTEXTW, 0, reinterpret_cast<LPARAM>(&tool));
        InvalidateRect(edit, nullptr, TRUE);
    }

    void Draw(HWND edit, HDC dc) const {
        RECT area{};
        GetClientRect(edit, &area);
        const int saved = SaveDC(dc);
        SetDCBrushColor(dc, ui::ToColorRef(palette.background));
        FillRect(dc, &area, static_cast<HBRUSH>(GetStockObject(DC_BRUSH)));
        SelectObject(dc, reinterpret_cast<HFONT>(SendMessageW(edit, WM_GETFONT, 0, 0)));
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, ui::ToColorRef(palette.secondary));
        std::wstring label(path);
        const auto tail = label.find_last_not_of(L"\\/");
        const auto last = label.find_last_of(L"\\/", tail);
        if (label.size() > 36 && last != std::wstring::npos && last > 3 && label[1] == L':') {
            const auto parent = label.find_last_of(L"\\/", last - 1);
            const std::wstring prefix = label.substr(0, 3) + L"\x2026";
            if (parent != std::wstring::npos && parent > 3) label = prefix + label.substr(parent);
            SIZE size{};
            GetTextExtentPoint32W(dc, label.c_str(), static_cast<int>(label.size()), &size);
            if (size.cx > area.right) label = prefix + std::wstring(path + last);
        }
        DrawTextW(dc, label.c_str(), -1, &area, DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX | DT_END_ELLIPSIS);
        RestoreDC(dc, saved);
    }
};

static LRESULT CALLBACK PathEditProc(HWND edit, UINT message, WPARAM key, LPARAM data, UINT_PTR id, DWORD_PTR owner) {
    auto* view = reinterpret_cast<InstallPathView*>(owner);
    if (message == WM_NCDESTROY) {
        RemoveWindowSubclass(edit, PathEditProc, id);
        DestroyWindow(view->tooltip);
        delete view;
    } else if (message == WM_SETTEXT || message == WM_KILLFOCUS || message == WM_SETFOCUS) {
        const auto result = DefSubclassProc(edit, message, key, data);
        view->Update(edit);
        return result;
    } else if ((message == WM_PAINT || message == WM_PRINTCLIENT) &&
               (GetFocus() != edit || (GetWindowLongW(edit, GWL_STYLE) & ES_READONLY))) {
        PAINTSTRUCT ps{};
        const bool print = message == WM_PRINTCLIENT;
        view->Draw(edit, print ? reinterpret_cast<HDC>(key) : BeginPaint(edit, &ps));
        if (!print) EndPaint(edit, &ps);
        return 0;
    } else if (key == VK_RETURN) {
        if (message == WM_GETDLGCODE) return DefSubclassProc(edit, message, key, data) | DLGC_WANTMESSAGE;
        if (message == WM_KEYDOWN) {
            if (!(data & (1L << 30))) PostMessageW(view->action, BM_CLICK, 0, 0);
            return 0;
        }
        if (message == WM_CHAR) return 0;
    }
    return DefSubclassProc(edit, message, key, data);
}

extern "C" __declspec(dllexport) BOOL __cdecl InstallerBindPathEdit(HWND edit, HWND button, BOOL dark, UINT dpi) {
    auto view = std::make_unique<InstallPathView>();
    view->action = button;
    view->palette = ui::ResolvePalette(dark != FALSE);
    view->tooltip = CreateWindowExW(WS_EX_TOPMOST, TOOLTIPS_CLASSW, nullptr, WS_POPUP | TTS_ALWAYSTIP | TTS_NOPREFIX,
        CW_USEDEFAULT, CW_USEDEFAULT, CW_USEDEFAULT, CW_USEDEFAULT, edit, nullptr, GetModuleHandleW(nullptr), nullptr);
    if (!view->tooltip) return FALSE;
    SendMessageW(view->tooltip, TTM_SETMAXTIPWIDTH, 0, MulDiv(520, dpi, 96));
    view->tool.cbSize = sizeof(TOOLINFOW);
    view->tool.uFlags = TTF_IDISHWND | TTF_SUBCLASS;
    view->tool.hwnd = GetParent(edit);
    view->tool.uId = reinterpret_cast<UINT_PTR>(edit);
    view->tool.lpszText = view->path;
    GetWindowTextW(edit, view->path, ARRAYSIZE(view->path));
    if (!SendMessageW(view->tooltip, TTM_ADDTOOLW, 0, reinterpret_cast<LPARAM>(&view->tool)) ||
        !SetWindowSubclass(edit, PathEditProc, 1, reinterpret_cast<DWORD_PTR>(view.get()))) {
        DestroyWindow(view->tooltip);
        return FALSE;
    }
    view.release();
    return TRUE;
}

// Return S_FALSE on cancellation. Only a verified filesystem path replaces the previous selection.
extern "C" __declspec(dllexport) HRESULT __cdecl InstallerPickFolder(HWND owner, LPCWSTR title, LPCWSTR current,
                                                                  LPWSTR output, UINT capacity) {
    if (!output || !capacity) return E_INVALIDARG;
    output[0] = 0;
    ShortcutCom com;
    if (!com.Ready()) return com.result;
    ComPtr<IFileOpenDialog> dialog;
    HRESULT hr = CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dialog));
    if (FAILED(hr)) return hr;
    FILEOPENDIALOGOPTIONS flags{};
    if (FAILED(hr = dialog->GetOptions(&flags))) return hr;
    if (FAILED(hr = dialog->SetOptions(flags | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST |
                                       FOS_NOCHANGEDIR | FOS_DONTADDTORECENT))) return hr;
    if (FAILED(hr = dialog->SetTitle(title))) return hr;
    std::wstring folder(current);
    while (folder.size() >= 3 && folder[1] == L':' && folder[2] == L'\\') {
        const DWORD attrs = GetFileAttributesW(folder.c_str());
        if (attrs != INVALID_FILE_ATTRIBUTES && (attrs & FILE_ATTRIBUTE_DIRECTORY)) {
            ComPtr<IShellItem> item;
            if (SUCCEEDED(SHCreateItemFromParsingName(folder.c_str(), nullptr, IID_PPV_ARGS(&item))))
                dialog->SetFolder(item.Get());
            break;
        }
        if (folder.size() == 3) break;
        folder.resize(std::max<size_t>(3, folder.find_last_of(L'\\')));
    }
    hr = dialog->Show(owner);
    if (hr == HRESULT_FROM_WIN32(ERROR_CANCELLED)) return S_FALSE;
    if (FAILED(hr)) return hr;
    ComPtr<IShellItem> chosen;
    if (FAILED(hr = dialog->GetResult(&chosen))) return hr;
    PWSTR selected = nullptr;
    if (FAILED(hr = chosen->GetDisplayName(SIGDN_FILESYSPATH, &selected))) return hr;
    if (wcslen(selected) >= capacity) hr = HRESULT_FROM_WIN32(ERROR_INSUFFICIENT_BUFFER);
    else wcscpy_s(output, capacity, selected);
    CoTaskMemFree(selected);
    return hr;
}
