import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { Card, Label } from '../../../shared/components';
import { colors } from '../../../theme';

type QuizAnswerProps = {
  answer: string;
  index: number;
  selected: boolean;
  confirmed: boolean;
  correct?: boolean | null;
  disabled?: boolean;
  onSelect: () => void;
};

export function QuizAnswer({
  answer,
  index,
  selected,
  confirmed,
  correct,
  disabled,
  onSelect,
}: QuizAnswerProps) {
  let borderColor: string = colors.border;
  let backgroundColor: string = colors.white;
  const isCorrect = confirmed && correct === true;
  const isWrong = confirmed && selected && correct === false;

  if (isCorrect) {
    borderColor = colors.success;
    backgroundColor = colors.successBg;
  } else if (isWrong) {
    borderColor = colors.error;
    backgroundColor = colors.errorBg;
  } else if (selected) {
    borderColor = colors.primary;
    backgroundColor = colors.warm;
  }

  return (
    <Card
      onPress={confirmed || disabled ? undefined : onSelect}
      accessibilityLabel={`${'ABCD'[index]}. ${answer}`}
      style={{ marginBottom: 8, borderColor, backgroundColor }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Label color={colors.muted} weight="bold">
          {'ABCD'[index]}
        </Label>
        <Label style={{ flex: 1 }}>{answer}</Label>
        <Ionicons
          name={isCorrect ? 'checkmark-circle' : isWrong ? 'close-circle' : selected ? 'radio-button-on-outline' : 'radio-button-off-outline'}
          size={20}
          color={isCorrect ? colors.success : isWrong ? colors.error : selected ? colors.primaryDark : colors.muted}
        />
      </View>
    </Card>
  );
}
