package expo.modules.phonecare

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantVisibilityTest {
  @Test fun wakeListenerStaysPausedUntilBothSessionAndActivityAreHidden() {
    val state = AssistantVisibility()
    assertFalse(state.active)
    state.showSession()
    assertTrue(state.active)
    state.showActivity()
    state.hideSession()
    assertTrue(state.active)
    state.hideActivity()
    assertFalse(state.active)
  }
}
