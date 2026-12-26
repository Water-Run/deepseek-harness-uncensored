package com.dshuai

import android.content.SharedPreferences

/** Development is permanent. Stable page ids are independent of the visible swipe order. */
internal data class PanelPreferences(val terminal: Boolean, val files: Boolean) {
    val order = buildList {
        if (files) add(2)
        add(0)
        if (terminal) add(1)
    }

    fun store(preferences: SharedPreferences) {
        preferences.edit().putBoolean("terminal", terminal).putBoolean("files", files).apply()
    }

    companion object {
        fun read(preferences: SharedPreferences) = PanelPreferences(
            preferences.getBoolean("terminal", true),
            preferences.getBoolean("files", true)
        )
    }
}
