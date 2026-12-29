package com.dshuai

import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.Typeface
import android.net.Uri
import android.os.PersistableBundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ScrollView
import androidx.activity.result.contract.ActivityResultContracts
import java.util.UUID

/** The recovery code lives only in the open dialog, pending picker or active backup operation. */
internal class HomeDialogs(
    private val activity: MainActivity,
    private val palette: () -> Palette,
    private val beforeChange: (() -> Unit) -> Unit,
    private val change: (StorageOperation.Personal) -> Unit,
) {
    private var pending: CharArray? = null
    private val create = activity.registerForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { result ->
        val uri = activity.document(result, READ_DOCUMENT or WRITE_DOCUMENT)
        val code = pending
        pending = null
        if (uri == null) code?.fill('\u0000')
        else if (code == null) activity.notice(activity.getString(R.string.home_export_failed))
        else change(StorageOperation.SaveHome(uri, code))
    }
    private val pick = activity.registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        activity.document(uri, READ_DOCUMENT)?.let { selected -> beforeChange { importCode(selected) } }
    }

    fun show() = with(activity) {
        palette().dialog(this).setTitle(R.string.home_title).setMessage(R.string.home_description)
            .setPositiveButton(R.string.home_export) { _, _ -> beforeChange { exportCode() } }
            .setNeutralButton(R.string.home_import) { _, _ -> launchPicker(pick, arrayOf("*/*")) }
            .setNegativeButton(android.R.string.cancel, null).show()
    }

    private fun secureForm(title: Int, introduction: Int, content: View, submit: Int): AlertDialog = with(activity) {
        val colors = palette()
        val body = form(label(getString(introduction) + "\n\n" + getString(R.string.image_restart), colors.ink))
        body.item(content)
        val dialog = colors.dialog(this).setTitle(title).setView(ScrollView(this).apply { addView(body) })
            .setNegativeButton(android.R.string.cancel, null).setPositiveButton(submit, null).create()
        dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        dialog.show()
        dialog
    }

    private fun exportCode() = with(activity) {
        val colors = palette()
        val code = HomeArchive.newCode()
        val display = label("", colors.accent, 16f).apply {
            isSaveEnabled = false
            setText(code, 0, code.size)
            gravity = Gravity.CENTER
            typeface = Typeface.MONOSPACE
            setPadding(dp(8), dp(12), dp(8), dp(12))
            round(colors.selected)
        }
        val saved = CheckBox(colors.themed(this)).apply {
            setText(R.string.home_code_saved)
            isSaveEnabled = false
        }
        val fields = column().apply {
            setPadding(0, dp(14), 0, 0)
            item(display)
            item(button(getString(R.string.home_copy), colors) {
                val clip = ClipData.newPlainText(getString(R.string.home_code), code.concatToString())
                clip.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
                getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
                notice(getString(R.string.home_copied))
            })
            item(saved)
        }
        val dialog = secureForm(R.string.home_code, R.string.home_code_prompt, fields, R.string.home_export)
        dialog.setOnDismissListener { code.fill('\u0000'); display.text = "" }
        val submit = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
        submit.isEnabled = false
        saved.setOnCheckedChangeListener { _, checked -> submit.isEnabled = checked }
        submit.setOnClickListener {
            pending = code.copyOf()
            dialog.dismiss()
            if (!launchPicker(create, "DSHU-home-" + UUID.randomUUID().toString().take(8) + ".zip")) dispose()
        }
    }

    private fun importCode(uri: Uri) = with(activity) {
        val field = EditText(palette().themed(this)).apply {
            setHint(R.string.home_code)
            isSingleLine = true
            isSaveEnabled = false
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            imeOptions = EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING or EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI
        }
        val dialog = secureForm(R.string.home_import, R.string.home_import_prompt, field, R.string.home_import)
        dialog.setOnDismissListener { field.text.clear() }
        val submit = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
        submit.setOnClickListener {
            val code = HomeArchive.parse(field.text)
            if (code == null) field.setError(getString(R.string.home_code_error))
            else {
                dialog.dismiss()
                change(StorageOperation.LoadHome(uri, code))
            }
        }
        field.setOnEditorActionListener { _, action, _ -> action == EditorInfo.IME_ACTION_DONE && submit.performClick() }
        field.requestFocus()
    }

    fun dispose() {
        pending?.fill('\u0000')
        pending = null
    }
}
