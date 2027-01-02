import { View } from "react-native";

import { Txt } from "./text";
import { BubbleView, TranscriptBlockView } from "./transcript-view";

export function HeldMessageView({ prompt }: { readonly prompt: string }) {
  return (
    <TranscriptBlockView>
      <View
        accessible
        accessibilityLabel={`Waiting for the agent’s next step: ${prompt}`}
        accessibilityLiveRegion="polite"
      >
        <BubbleView mine>
          <Txt>{prompt}</Txt>
        </BubbleView>
      </View>
    </TranscriptBlockView>
  );
}
