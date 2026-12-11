import { Ionicons } from '@expo/vector-icons';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Field, Label } from '../../../shared/components';
import { getVietnamNow, parseVietnamDate } from '../../../shared/utils/date';
import { colors, radius } from '../../../theme';

type PickerFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
};

const pad = (value: number) => String(value).padStart(2, '0');

function PickerModal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.panel} accessibilityViewIsModal>
          <Label weight="bold" size={18} style={{ marginBottom: 16 }}>
            {title}
          </Label>
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function DatePickerField({ label, value, onChangeText }: PickerFieldProps) {
  const [month, setMonth] = useState<Date | null>(null);
  const today = getVietnamNow().date;
  const selected = parseVietnamDate(value);
  const open = () => {
    Keyboard.dismiss();
    setMonth(selected ?? parseVietnamDate(today));
  };
  const choose = (date: string) => {
    onChangeText(date);
    setMonth(null);
  };
  const calendarDate = month ?? selected ?? parseVietnamDate(today)!;
  const year = calendarDate.getUTCFullYear();
  const monthIndex = calendarDate.getUTCMonth();
  const offset = (new Date(Date.UTC(year, monthIndex, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const moveMonth = (delta: number) =>
    setMonth(new Date(Date.UTC(year, monthIndex + delta, 1, 12)));

  return (
    <>
      <Field
        label={label}
        value={value}
        onChangeText={onChangeText}
        placeholder="DD/MM/YYYY"
        autoCorrect={false}
        autoCapitalize="none"
        icon="calendar-outline"
        onIconPress={open}
        iconAccessibilityLabel="Mở lịch chọn ngày khởi hành"
      />
      {month && (
        <PickerModal title="Chọn ngày khởi hành" close={() => setMonth(null)}>
          <View style={styles.monthHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tháng trước"
              hitSlop={8}
              onPress={() => moveMonth(-1)}
              style={styles.arrow}
            >
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
            <Label weight="bold">
              Tháng {monthIndex + 1}/{year}
            </Label>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tháng sau"
              hitSlop={8}
              onPress={() => moveMonth(1)}
              style={styles.arrow}
            >
              <Ionicons name="chevron-forward" size={22} color={colors.ink} />
            </Pressable>
          </View>
          <View style={styles.week}>
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => (
              <View key={day} style={styles.day}>
                <Label size={12} color={colors.muted}>
                  {day}
                </Label>
              </View>
            ))}
          </View>
          {Array.from({ length: Math.ceil((offset + days) / 7) }, (_, week) => (
            <View key={week} style={styles.week}>
              {Array.from({ length: 7 }, (_, column) => {
                const day = week * 7 + column - offset + 1;
                if (day < 1 || day > days) return <View key={column} style={styles.day} />;
                const date = `${pad(day)}/${pad(monthIndex + 1)}/${year}`;
                const active =
                  selected?.getUTCFullYear() === year &&
                  selected.getUTCMonth() === monthIndex &&
                  selected.getUTCDate() === day;
                return (
                  <Pressable
                    key={column}
                    accessibilityRole="button"
                    accessibilityLabel={date}
                    accessibilityState={{ selected: active }}
                    onPress={() => choose(date)}
                    style={[
                      styles.day,
                      active && styles.selected,
                      date === today && !active && { borderColor: colors.primary, borderWidth: 1 },
                    ]}
                  >
                    <Label size={14} weight={active ? 'bold' : 'regular'}>
                      {day}
                    </Label>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <View style={styles.actions}>
            <Button title="Hủy" kind="outline" onPress={() => setMonth(null)} style={{ flex: 1 }} />
            <Button title="Hôm nay" onPress={() => choose(today)} style={{ flex: 1 }} />
          </View>
        </PickerModal>
      )}
    </>
  );
}

const ROW_HEIGHT = 44;

function TimeWheel({
  label,
  count,
  value,
  onChange,
}: {
  label: string;
  count: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const initial = useRef({ x: 0, y: value * ROW_HEIGHT });
  const positioned = useRef(false);
  const select = (index: number) => {
    onChange(index);
    scroll.current?.scrollTo({ y: index * ROW_HEIGHT, animated: false });
  };
  return (
    <View style={{ flex: 1, alignItems: 'stretch' }}>
      <Label size={13} color={colors.muted} style={{ textAlign: 'center', marginBottom: 4 }}>
        {label}
      </Label>
      <ScrollView
        ref={scroll}
        accessibilityLabel={label}
        style={{ height: ROW_HEIGHT * 5 }}
        contentContainerStyle={{ paddingVertical: ROW_HEIGHT * 2 }}
        contentOffset={initial.current}
        onContentSizeChange={() => {
          if (!positioned.current && scroll.current) {
            positioned.current = true;
            scroll.current.scrollTo({ y: initial.current.y, animated: false });
          }
        }}
        snapToInterval={ROW_HEIGHT}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        bounces={false}
        scrollEventThrottle={16}
        onScroll={(event) => {
          const index = Math.round(event.nativeEvent.contentOffset.y / ROW_HEIGHT);
          onChange(Math.max(0, Math.min(count - 1, index)));
        }}
      >
        {Array.from({ length: count }, (_, index) => (
          <Pressable
            key={index}
            accessibilityRole="button"
            accessibilityLabel={`${pad(index)} ${label.toLowerCase()}`}
            accessibilityState={{ selected: index === value }}
            onPress={() => select(index)}
            style={[styles.wheelRow, index === value && styles.selected]}
          >
            <Label
              size={22}
              weight={index === value ? 'bold' : 'regular'}
              color={index === value ? colors.ink : colors.muted}
            >
              {pad(index)}
            </Label>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function TimePicker({
  label,
  value,
  close,
  confirm,
}: {
  label: string;
  value: string;
  close: () => void;
  confirm: (value: string) => void;
}) {
  const [hour, setHour] = useState(Number(value.slice(0, 2)) || 0);
  const [minute, setMinute] = useState(Number(value.slice(3, 5)) || 0);
  return (
    <PickerModal title={label} close={close}>
      <Label size={13} color={colors.muted} style={{ textAlign: 'center' }}>
        Vuốt lên hoặc xuống để chọn giờ và phút
      </Label>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 12 }}>
        <TimeWheel label="Giờ" count={24} value={hour} onChange={setHour} />
        <Label size={24} weight="bold" style={{ marginTop: 22 }}>
          :
        </Label>
        <TimeWheel label="Phút" count={60} value={minute} onChange={setMinute} />
      </View>
      <View style={styles.actions}>
        <Button title="Hủy" kind="outline" onPress={close} style={{ flex: 1 }} />
        <Button
          title={`Chọn ${pad(hour)}:${pad(minute)}`}
          onPress={() => confirm(`${pad(hour)}:${pad(minute)}`)}
          style={{ flex: 1 }}
        />
      </View>
    </PickerModal>
  );
}

export function TimePickerField({ label, value, onChangeText }: PickerFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={{ marginBottom: 14 }}>
      <Label size={13} weight="medium" style={{ marginBottom: 6 }}>
        {label}
      </Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value}`}
        onPress={() => setVisible(true)}
        style={styles.timeField}
      >
        <Label size={14}>{value}</Label>
        <Ionicons name="time-outline" size={20} color={colors.primaryDark} />
      </Pressable>
      {visible && (
        <TimePicker
          label={label}
          value={value}
          close={() => setVisible(false)}
          confirm={(time) => {
            onChangeText(time);
            setVisible(false);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#00000066',
  },
  panel: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 18,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  arrow: { padding: 8 },
  week: { flexDirection: 'row', gap: 3, marginBottom: 3 },
  day: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  selected: { backgroundColor: colors.warm, borderColor: colors.warmBorder, borderWidth: 1 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  wheelRow: {
    height: ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  timeField: {
    height: 49,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.subtle,
  },
});
