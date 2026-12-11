import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import { Card, Label } from '../../../shared/components';
import { colors } from '../../../theme';
import type { StopView } from '../types';

type StopCardProps = {
  stop: StopView;
  onPress?: () => void;
  editing?: boolean;
  onRemove?: () => void;
  onCheck?: () => void;
  checked?: boolean;
};

export function StopCard({
  stop,
  onPress,
  editing = false,
  onRemove,
  onCheck,
  checked = false,
}: StopCardProps) {
  return (
    <Card onPress={onPress} style={checked ? { opacity: 0.65 } : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Label size={12} weight="bold" color={checked ? colors.muted : colors.primaryDark}>
          {stop.start} – {stop.end}
          {editing ? ' · Khung giờ gợi ý' : ''}
        </Label>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {onCheck ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation?.();
                onCheck();
              }}
              hitSlop={8}
              style={{ padding: 2 }}
              accessibilityLabel={checked ? 'Bỏ đánh dấu đã đến' : 'Đánh dấu đã đến'}
            >
              <Ionicons
                name={checked ? 'checkmark-circle' : 'checkmark-circle-outline'}
                size={22}
                color={checked ? colors.success : colors.muted}
              />
            </Pressable>
          ) : null}
          {editing && onPress ? (
            <Ionicons name="create-outline" size={19} color={colors.primaryDark} />
          ) : null}
          {onRemove ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation?.();
                onRemove();
              }}
              hitSlop={8}
              style={{ padding: 2 }}
            >
              <Ionicons name="trash-outline" size={19} color={colors.error} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 10 }}>
        <Ionicons
          name={checked ? 'location' : 'location-outline'}
          size={22}
          color={checked ? colors.success : colors.ink}
        />
        <View style={{ flex: 1 }}>
          <Label size={14} weight="bold" color={checked ? colors.muted : colors.ink}>
            {stop.name}
            {checked ? '  ✓' : ''}
          </Label>
          <Label size={12} color={colors.muted}>
            {stop.description}
          </Label>
        </View>
        {onPress && !editing ? (
          <Ionicons name="chevron-forward-outline" size={16} color={colors.muted} />
        ) : null}
      </View>
    </Card>
  );
}
