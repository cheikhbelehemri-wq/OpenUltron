package expo.modules.phonecare

import android.app.Activity
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognitionService
import android.speech.SpeechRecognizer
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService

/** Default assistant entry point. All conversational work remains in the React Native app. */
class UltronVoiceInteractionService : VoiceInteractionService() {
  override fun onLaunchVoiceAssistFromKeyguard() {
    startActivity(assistantActivityIntent(this))
  }
}

class UltronVoiceInteractionSessionService : VoiceInteractionSessionService() {
  override fun onNewSession(args: Bundle): VoiceInteractionSession = UltronSession(this)
}

class UltronSession(context: Context) : VoiceInteractionSession(context) {
  override fun onShow(args: Bundle?, showFlags: Int) {
    super.onShow(args, showFlags)
    AssistantSessionState.sessionShown(context)
    startAssistantActivity(assistantActivityIntent(context))
  }

  override fun onHide() {
    super.onHide()
    AssistantSessionState.sessionHidden(context)
  }
}

private fun assistantActivityIntent(context: Context): Intent =
  Intent().setComponent(ComponentName(context.packageName, "${context.packageName}.AssistantActivity"))
    .setAction(AssistantSessionState.ACTION)
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)

/** A deliberately non-transcribing stub; Android's system recognition is not proxied by Ultron. */
class UltronRecognitionService : RecognitionService() {
  override fun onStartListening(intent: Intent?, listener: Callback?) {
    listener?.error(SpeechRecognizer.ERROR_CLIENT)
  }

  override fun onStopListening(listener: Callback?) {
    listener?.error(SpeechRecognizer.ERROR_CLIENT)
  }

  override fun onCancel(listener: Callback?) = Unit
}

/** Shared process state gates the always-on wake listener while the assistant UI is visible. */
object AssistantSessionState {
  const val ACTION = "com.openultron.mobile.ASSISTANT_SESSION"

  private val visibility = AssistantVisibility()

  val active: Boolean get() = visibility.active

  fun sessionShown(context: Context) {
    visibility.showSession()
    Wake.assistantSessionChanged(context)
  }

  fun sessionHidden(context: Context) {
    visibility.hideSession()
    Wake.assistantSessionChanged(context)
  }

  fun activityStarted(context: Context) {
    visibility.showActivity()
    Wake.assistantSessionChanged(context)
  }

  fun activityStopped(context: Context) {
    visibility.hideActivity()
    Wake.assistantSessionChanged(context)
  }
}

/** Android's assistant settings entry point for older and newer RoleManager versions. */
object AssistantSettings {
  fun isDefault(context: Context): Boolean = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
    context.getSystemService(RoleManager::class.java)?.isRoleHeld(RoleManager.ROLE_ASSISTANT) == true
  } else {
    Settings.Secure.getString(context.contentResolver, "voice_interaction_service") ==
      ComponentName(context, UltronVoiceInteractionService::class.java).flattenToString()
  }

  fun openSettings(activity: Activity) {
    val intents = listOf(
      Intent(Settings.ACTION_VOICE_INPUT_SETTINGS),
      Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
    )
    for (intent in intents) {
      try {
        activity.startActivity(intent)
        return
      } catch (_: ActivityNotFoundException) {
        // Try the general default-apps page on devices without the voice settings page.
      }
    }
    throw IllegalStateException("This phone has no assistant selection settings page.")
  }
}
