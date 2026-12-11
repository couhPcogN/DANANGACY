import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, radius } from '../../../theme';

import { Label } from './Label';
import type { IconName } from './types';

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad' | 'url';
  icon?: IconName;
  onIconPress?: () => void;
  iconAccessibilityLabel?: string;
  multiline?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  returnKeyType?: 'done' | 'next' | 'search' | 'go';
  onSubmitEditing?: () => void;
  textContentType?:
    | 'none'
    | 'emailAddress'
    | 'password'
    | 'newPassword'
    | 'telephoneNumber'
    | 'name';
  editable?: boolean;
};

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType = 'default',
  icon,
  onIconPress,
  iconAccessibilityLabel,
  multiline = false,
  autoCapitalize,
  autoCorrect,
  returnKeyType = 'done',
  onSubmitEditing,
  textContentType,
  editable = true,
}: FieldProps) {
  const normalizedAutoCapitalize =
    autoCapitalize ??
    (keyboardType === 'email-address' || keyboardType === 'numeric' || keyboardType === 'url'
      ? 'none'
      : 'sentences');
  const normalizedAutoCorrect = autoCorrect ?? keyboardType === 'default';
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? (
        <Label size={13} weight="medium" style={{ marginBottom: 6 }}>
          {label}
        </Label>
      ) : null}
      <View style={styles.field}>
        <TextInput
          accessibilityLabel={label || placeholder || 'Trường nhập'}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={normalizedAutoCapitalize}
          autoCorrect={normalizedAutoCorrect}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          textContentType={textContentType}
          multiline={multiline}
          editable={editable}
          style={[
            styles.input,
            multiline && { height: 76, textAlignVertical: 'top' },
            !editable && { color: colors.muted },
          ]}
        />
        {icon && onIconPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={iconAccessibilityLabel ?? label}
            hitSlop={8}
            onPress={onIconPress}
            style={{ padding: 6 }}
          >
            <Ionicons name={icon} size={20} color={colors.primaryDark} />
          </Pressable>
        ) : icon ? (
          <Ionicons name={icon} size={20} color={colors.muted} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 49,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.subtle,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    color: colors.ink,
    fontSize: 14,
    fontFamily: 'BeVietnamPro_400Regular',
    padding: 0,
  },
});
