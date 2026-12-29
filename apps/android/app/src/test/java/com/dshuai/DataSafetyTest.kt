package com.dshuai

import java.nio.file.Path
import org.junit.Assert.assertArrayEquals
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
}
