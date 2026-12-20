package expo.modules.phonecare

/** Pure visibility state used to pause the wake-word recorder for the assistant UI. */
class AssistantVisibility {
  @Volatile private var sessionVisible = false
  @Volatile private var activityVisible = false

  val active get() = sessionVisible || activityVisible

  fun showSession() { sessionVisible = true }
  fun hideSession() { sessionVisible = false }
  fun showActivity() { activityVisible = true }
  fun hideActivity() {
    activityVisible = false
    sessionVisible = false
  }
}
