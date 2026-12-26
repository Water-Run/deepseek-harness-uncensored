package com.dshuai

import android.content.ContextWrapper
import android.content.pm.PackageManager
import android.net.Uri
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DocumentsTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    @Test fun onlyGrantedDocumentsOutsideTheAppAreAccepted() {
        val context = object : ContextWrapper(instrumentation.targetContext) {
            override fun checkUriPermission(uri: Uri, pid: Int, uid: Int, modeFlags: Int): Int =
                if (uri.lastPathSegment == "readable" && modeFlags == READ_DOCUMENT)
                    PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED
        }
        val document = Uri.parse("content://test.documents/document/readable")
        assertTrue(context.documentGranted(document, READ_DOCUMENT))
        assertFalse(context.documentGranted(document, WRITE_DOCUMENT))
        assertFalse(context.documentGranted(document, READ_DOCUMENT or WRITE_DOCUMENT))
        for (uri in listOf(
            "https://example.com/readable", "file:///readable", "content:///readable",
            "content://test.documents/document/unavailable", "content://${context.packageName}.shared/readable",
            "content://0@${context.packageName}.shared/readable"
        )) {
            assertFalse(context.documentGranted(Uri.parse(uri), READ_DOCUMENT))
        }
    }

    @Test fun switchingOrLosingAPageNeverRoutesASelectionToTheNextPage() {
        instrumentation.runOnMainSync {
            val first = WebView(instrumentation.targetContext)
            val second = WebView(instrumentation.targetContext)
            try {
                var opens = 0
                val upload = WebUpload { ++opens < 4 }
                val results = mutableListOf<List<Uri>?>()
                val callback = android.webkit.ValueCallback<Array<Uri>> { results.add(it?.toList()) }
                val uris = listOf(Uri.parse("content://test.documents/document/first"))
                assertTrue(upload.request(first, callback, true))
                upload.abandon(first, rendererGone = true)
                assertFalse(upload.request(second, callback, false))
                upload.complete(uris)
                assertTrue(results.isEmpty())
                assertTrue(upload.request(second, callback, true))
                upload.abandon(first)
                upload.complete(uris)
                assertEquals(listOf(uris), results)
                assertTrue(upload.request(second, callback, false))
                upload.abandon(second)
                upload.complete(uris)
                assertTrue(upload.request(first, callback, false))
                assertEquals(listOf(uris, null, null), results)
            } finally {
                first.destroy()
                second.destroy()
            }
        }
    }
}
