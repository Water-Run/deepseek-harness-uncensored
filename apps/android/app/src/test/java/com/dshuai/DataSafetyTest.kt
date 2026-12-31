package com.dshuai

import java.nio.file.Path
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DataSafetyTest {
    @Test fun protectedHomePathsBlockCoreDataRootsButAllowUserProjectFiles() {
        val home = Path.of("/data/data/com.dshuai/files/home")
        assertTrue(isProtectedHomePath(home.resolve(".dsh-uncensored"), home))
        assertTrue(isProtectedHomePath(home.resolve("work"), home))
        assertTrue(isProtectedHomePath(home.resolve(".l2s"), home))
        assertTrue(isProtectedHomePath(home.resolve(".l2s/.l2s.app-1a2b0001"), home))
        assertTrue(isProtectedHomePath(home.resolve("work/../.dsh-uncensored"), home))
        assertTrue(isProtectedHomePath(home.resolve(".dsh-uncensored/../work"), home))

        // Regular files inside work or other home directories remain freely editable and removable.
        assertFalse(isProtectedHomePath(home.resolve("work/project/main.py"), home))
        assertFalse(isProtectedHomePath(home.resolve("work/project"), home))
        assertFalse(isProtectedHomePath(home.resolve("notes.md"), home))
        assertFalse(isProtectedHomePath(home.resolve(".dsh-uncensored/cache.tmp"), home))
    }

    @Test fun recoveryCodesGenerateNormalizedHighEntropyTokensAndRejectMalformedInput() {
        val first = HomeArchive.newCode()
        val second = HomeArchive.newCode()
        assertFalse(first.contentEquals(second))
        val parsed = HomeArchive.parse(first.concatToString().lowercase().replace('-', ' '))
        assertNotNull(parsed)
        assertArrayEquals(first, parsed)
        assertNull(HomeArchive.parse("SHORT-CODE"))
        assertNull(HomeArchive.parse("00000-11111-OOOOO-IIIII-LLLLL-AAAAA"))
        first.fill('\u0000')
        second.fill('\u0000')
        parsed?.fill('\u0000')
    }

    @Test fun posixTimeZoneNormalizesIanaAndCustomOffsetsWhileRejectingUnsafeValues() {
        assertEquals("Asia/Shanghai", posixTimeZone("Asia/Shanghai"))
        assertEquals("America/Argentina/Buenos_Aires", posixTimeZone("America/Argentina/Buenos_Aires"))
        assertEquals("UTC", posixTimeZone("UTC"))
        assertEquals("UTC-08:00", posixTimeZone("GMT+08:00"))
        assertEquals("UTC+05:30", posixTimeZone("GMT-05:30"))
        assertNull(posixTimeZone(null))
        assertNull(posixTimeZone(""))
        assertNull(posixTimeZone("   "))
        assertNull(posixTimeZone("../etc/passwd"))
        assertNull(posixTimeZone("Asia/Shanghai; id"))
    }
}
