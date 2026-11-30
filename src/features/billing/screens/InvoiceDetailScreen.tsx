import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Share, StyleSheet } from 'react-native';
import {
  AppHeader,
  AppScreen,
  ErrorState,
  PrimaryButton,
  SecondaryButton,
  SkeletonCard,
} from '@/components';
import { ReceiptPreview } from '@/features/billing/components';
import type { CustomerStackParamList } from '@/navigation';
import { useInvoiceDetail } from '@/services/billing';
import { formatDate, money, spacing } from '@/theme';

type Props = NativeStackScreenProps<CustomerStackParamList, 'InvoiceDetail'>;
export default function InvoiceDetailScreen({ route, navigation }: Props) {
  const query = useInvoiceDetail(route.params.id);
  if (query.isPending)
    return (
      <AppScreen>
        <AppHeader title="Invoice details" showBack />
        <SkeletonCard lines={7} />
      </AppScreen>
    );
  if (query.isError || !query.data)
    return (
      <AppScreen>
        <AppHeader title="Invoice details" showBack />
        <ErrorState
          title="Invoice unavailable"
          message="This invoice could not be found."
          retry={() => void query.refetch()}
        />
      </AppScreen>
    );
  const invoice = query.data;
  const payable = invoice.status === 'pending' || invoice.status === 'overdue';
  return (
    <AppScreen contentContainerStyle={styles.content}>
      <AppHeader
        title="Invoice details"
        subtitle={query.data.invoiceNumber}
        showBack
      />
      <ReceiptPreview invoice={query.data} />
      {payable ? (
        <PrimaryButton
          title={`Pay ${money(invoice.amount)}`}
          icon="lock-closed-outline"
          onPress={() => navigation.navigate('PaymentMethods')}
        />
      ) : null}
      <SecondaryButton
        title="Share receipt"
        icon="share-outline"
        onPress={() =>
          void Share.share({
            message: [
              `AIRMAX invoice ${invoice.invoiceNumber}`,
              `${invoice.packageName} · ${money(invoice.amount)}`,
              `Status: ${invoice.status}`,
              `Due ${formatDate(invoice.dueDate)}`,
            ].join('\n'),
          })
        }
      />
    </AppScreen>
  );
}
const styles = StyleSheet.create({
  content: { paddingBottom: spacing.huge, gap: spacing.lg },
});
