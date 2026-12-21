package expo.modules.phonecare

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import java.io.ByteArrayOutputStream

/**
 * Attachments the owner picks with Android's own file picker. Nothing is kept on disk:
 * an image is shrunk here and sent as base64, and a readable file is read up to a limit.
 * A picked PDF or a binary file is only named, so JavaScript can tell the owner.
 */
object Pick {
  const val REQUEST = 7304
  const val MAX_SIDE = 1024
  const val MAX_IMAGE_BYTES = 1_500_000
  const val MAX_TEXT_BYTES = 150_000

  fun intent(kind: String): Intent =
    if (kind == "image") {
      Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
    } else {
      Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
    }

  /** Reads what was picked. Returns null when nothing was picked. */
  fun read(context: Context, uri: Uri, wanted: String): Map<String, Any?>? {
    val name = name(context, uri)
    val mime = context.contentResolver.getType(uri) ?: mimeOf(name)
    if (wanted == "image" || mime.startsWith("image/")) return image(context, uri, name)
    val size = sizeOf(context, uri)
    if (mime == "application/pdf" || name.endsWith(".pdf", ignoreCase = true)) {
      return mapOf("name" to name, "mime" to mime.ifEmpty { "application/pdf" }, "size" to size)
    }
    val input = context.contentResolver.openInputStream(uri) ?: return null
    input.use { stream ->
      val buffer = ByteArrayOutputStream()
      val chunk = ByteArray(8192)
      var truncated = false
      while (true) {
        val n = stream.read(chunk)
        if (n < 0) break
        val room = MAX_TEXT_BYTES - buffer.size()
        if (room <= 0) {
          truncated = true
          break
        }
        buffer.write(chunk, 0, minOf(n, room))
        if (n > room) {
          truncated = true
          break
        }
      }
      val bytes = buffer.toByteArray()
      if (bytes.any { it == 0.toByte() }) {
        return mapOf("name" to name, "mime" to mime, "size" to size, "binary" to true)
      }
      return mapOf(
        "name" to name, "mime" to mime, "size" to size,
        "text" to String(bytes, Charsets.UTF_8), "truncated" to truncated,
      )
    }
  }

  private fun image(context: Context, uri: Uri, name: String): Map<String, Any?> {
    val resolver = context.contentResolver
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
      ?: throw CareException("I couldn’t open that image.")
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw CareException("That image could not be read.")
    var sample = 1
    while (bounds.outWidth / sample > MAX_SIDE * 2 || bounds.outHeight / sample > MAX_SIDE * 2) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
      ?: throw CareException("That image could not be read.")
    val scale = minOf(1f, MAX_SIDE.toFloat() / maxOf(decoded.width, decoded.height))
    val width = maxOf(1, (decoded.width * scale).toInt())
    val height = maxOf(1, (decoded.height * scale).toInt())
    val bitmap = if (width == decoded.width && height == decoded.height) decoded else Bitmap.createScaledBitmap(decoded, width, height, true)
    var quality = 85
    val out = ByteArrayOutputStream()
    while (true) {
      out.reset()
      bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
      if (out.size() <= MAX_IMAGE_BYTES || quality <= 35) break
      quality -= 15
    }
    val bytes = out.toByteArray()
    if (bytes.size > MAX_IMAGE_BYTES) throw CareException("That image is still too big after shrinking. Try a smaller one.")
    return mapOf(
      "name" to name, "mime" to "image/jpeg", "size" to bytes.size,
      "width" to bitmap.width, "height" to bitmap.height,
      "base64" to Base64.encodeToString(bytes, Base64.NO_WRAP),
    )
  }

  private fun name(context: Context, uri: Uri): String {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        val column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (column >= 0) cursor.getString(column)?.takeIf { it.isNotBlank() }?.let { return it }
      }
    }
    return uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() } ?: "file"
  }

  private fun sizeOf(context: Context, uri: Uri): Double {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        val column = cursor.getColumnIndex(OpenableColumns.SIZE)
        if (column >= 0 && !cursor.isNull(column)) return cursor.getLong(column).toDouble()
      }
    }
    return 0.0
  }

  private fun mimeOf(name: String): String = when (name.substringAfterLast('.', "").lowercase()) {
    "jpg", "jpeg" -> "image/jpeg"
    "png" -> "image/png"
    "webp" -> "image/webp"
    "gif" -> "image/gif"
    "pdf" -> "application/pdf"
    "json" -> "application/json"
    "md", "markdown" -> "text/markdown"
    "csv" -> "text/csv"
    "txt", "log", "ts", "tsx", "js", "jsx", "py", "java", "kt", "c", "h", "cpp", "cs", "go", "rs", "rb", "php", "sh", "sql", "ini", "conf", "toml", "xml", "yaml", "yml", "html", "css" -> "text/plain"
    else -> ""
  }
}
