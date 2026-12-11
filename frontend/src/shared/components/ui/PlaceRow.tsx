import { Ionicons } from '@expo/vector-icons';
import type { ImageSourcePropType } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { colors } from '../../../theme';

import { Card } from './Card';
import { Label } from './Label';
import { Pill } from './Pill';
import { PlacePhoto } from './PlacePhoto';
import type { IconName } from './types';

type PlaceRowData = {
  name: string;
  area: string;
  space: 'INDOOR' | 'OUTDOOR' | 'MIXED';
  category: 'Thiên nhiên' | 'Văn hóa' | 'Kiến trúc' | 'Lịch sử' | 'Khác';
  characteristics: string[];
  image?: ImageSourcePropType;
};

type PlaceRowProps = {
  place: PlaceRowData;
  onPress?: () => void;
  selected?: boolean;
  trailing?: IconName;
  small?: boolean;
};

export function PlaceRow({
  place,
  onPress,
  selected = false,
  trailing = 'chevron-forward',
  small = false,
}: PlaceRowProps) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`Mở ${place.name}${selected ? ', đã chọn' : ''}`}
      style={[styles.placeRow, selected && { borderColor: colors.primary }]}
    >
      <View style={{ width: small ? 68 : 100, height: small ? 68 : 100, marginRight: 12 }}>
        <PlacePhoto source={place.image} name={place.name} height={small ? 68 : 100} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Label size={14} weight="bold">
          {place.name}
        </Label>
        {!small ? (
          <Label size={12} color={colors.muted} style={{ marginTop: 4 }}>
            {place.area}
          </Label>
        ) : null}
        <View style={{ alignSelf: 'flex-start', marginTop: 6 }}>
          <Pill
            title={place.space === 'MIXED' ? 'Trong nhà & ngoài trời' : place.space === 'INDOOR' ? 'Trong nhà' : 'Ngoài trời'}
            tone={place.space === 'INDOOR' ? 'green' : 'blue'}
          />
        </View>
      </View>
      <Ionicons name={trailing} size={19} color={colors.primaryDark} />
    </Card>
  );
}

const styles = StyleSheet.create({
  placeRow: { flexDirection: 'row', alignItems: 'center' },
});
