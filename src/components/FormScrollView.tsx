import type { ComponentProps } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

// Leave room below the caret for the field border and its next action.
// Forward the ref as well, since FlatList uses it to control the scroll view.
export function FormScrollView(
  props: ComponentProps<typeof KeyboardAwareScrollView>,
) {
  return (
    <KeyboardAwareScrollView
      bottomOffset={80}
      extraKeyboardSpace={16}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      {...props}
    />
  );
}
