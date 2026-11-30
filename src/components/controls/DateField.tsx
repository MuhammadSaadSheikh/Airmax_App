import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { formatDate, spacing } from '@/theme';
import { TextField } from './TextField';

/** Local calendar day as YYYY-MM-DD, the format the API and filters use. */
export function toDayString(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromDayString(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day) : new Date();
}

type DateFieldProps = {
  label: string;
  /** YYYY-MM-DD, or '' when nothing is picked yet. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  minimumDate?: Date;
  maximumDate?: Date;
};

/** A read-only field that opens the platform date picker when tapped. */
export function DateField({
  label,
  value,
  onChange,
  placeholder = 'Select a date',
  error,
  minimumDate,
  maximumDate,
}: DateFieldProps) {
  const [iosOpen, setIosOpen] = useState(false);
  const current = value ? fromDayString(value) : new Date();

  const handle = (event: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS === 'ios' && event.type !== 'set') return;
    setIosOpen(false);
    if (event.type === 'set' && picked) onChange(toDayString(picked));
  };

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        minimumDate,
        maximumDate,
        onChange: handle,
      });
    } else {
      setIosOpen(open => !open);
    }
  };

  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDate(value) : placeholder}`}
        onPress={open}
      >
        <View pointerEvents="none">
          <TextField
            label={label}
            icon="calendar-outline"
            value={value ? formatDate(value) : ''}
            placeholder={placeholder}
            editable={false}
            error={error}
          />
        </View>
      </Pressable>
      {Platform.OS === 'ios' && iosOpen ? (
        <DateTimePicker
          value={current}
          mode="date"
          display="inline"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(event, picked) => {
            if (picked) onChange(toDayString(picked));
            if (event.type !== 'set') setIosOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs },
});
