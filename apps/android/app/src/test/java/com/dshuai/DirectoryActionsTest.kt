package com.dshuai

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DirectoryActionsTest {
    private val shared = File("/project")
    private val first = LocalWorkspace("first", shared, "Service")
    private val second = first.copy(id = "second")

    @Test fun selectedWorkspaceRequiresBothIdAndPath() {
        val entries = listOf(first, second)
        assertEquals(second.id, entries.selectedWorkspaceId(shared, second.id))
        assertNull(entries.selectedWorkspaceId(shared, "gone"))
        assertNull(entries.selectedWorkspaceId(File("/moved"), second.id))
        assertNull(entries.selectedWorkspaceId(null, second.id))
    }

    @Test fun pathOnlyMessageNeverSelectsAnArbitraryWorkspace() {
        assertNull(listOf(first, second).selectedWorkspaceId(shared, ""))
        assertEquals(first.id, listOf(first).selectedWorkspaceId(shared, ""))
    }

    @Test fun collidingLabelsShowTheConfirmedWorkspaceId() {
        assertEquals("Service · second", second.labelAmong(listOf(first, second)))
        assertEquals("Service", second.labelAmong(listOf(first.copy(title = "Other"), second)))
        assertEquals("Service", second.labelAmong(listOf(first.copy(path = File("/other")), second)))
    }
}
