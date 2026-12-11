import { Image, View } from 'react-native';
import { Card, Label } from '../../../shared/components';
import { images } from '../../../config/images';

type GoogleButtonProps = { title: string; onPress: () => void; disabled?: boolean };

export function GoogleButton({ title, onPress, disabled }: GoogleButtonProps) {
  return (
    <Card
      onPress={disabled ? undefined : onPress}
      style={{
        minHeight: 52,
        justifyContent: 'center',
        marginBottom: 0,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <View
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}
      >
        <Image source={images.google} style={{ width: 20, height: 20 }} />
        <Label weight="bold">{title}</Label>
      </View>
    </Card>
  );
}
