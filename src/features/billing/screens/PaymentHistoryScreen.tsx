import { useCallback } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import {
  AppHeader,
  AppScreen,
  EmptyState,
  ErrorState,
  SkeletonCard,
  PrimaryButton,
} from '@/components';
import { TransactionItem } from '@/features/billing/components';
import { usePagedPaymentHistory, type Payment } from '@/services/billing';
import { useCustomerProfile } from '@/services/customer/customerQueries';
import { spacing } from '@/theme';

export default function PaymentHistoryScreen() {
  const profileQuery = useCustomerProfile();
  const query = usePagedPaymentHistory(profileQuery.data?.id);
  const renderItem = useCallback(
    ({ item }: { item: Payment }) => <TransactionItem payment={item} />,
    [],
  );
  const separator = useCallback(() => <View style={styles.separator} />, []);
  if (!profileQuery.isError && (profileQuery.isPending || query.isPending))
    return (
      <AppScreen>
        <AppHeader title="Payment history" showBack />
        <View style={styles.loading}>
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </View>
      </AppScreen>
    );
  if (profileQuery.isError || (query.isError && !query.data))
    return (
      <AppScreen>
        <AppHeader title="Payment history" showBack />
        <ErrorState
          title="History unavailable"
          message="We couldn't load your transactions."
          retry={() => {
            void profileQuery.refetch();
            void query.refetch();
          }}
        />
      </AppScreen>
    );
  return (
    <AppScreen scroll={false} contentContainerStyle={styles.screen}>
      <FlatList
        data={query.data?.pages
          .flatMap(page => page.payments)
          .sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
          )}
        ListFooterComponent={
          query.hasNextPage ? (
            <PrimaryButton
              title={
                query.isFetchNextPageError
                  ? 'Retry loading more'
                  : 'Load more transactions'
              }
              loading={query.isFetchingNextPage}
              onPress={() => {
                void query.fetchNextPage();
              }}
            />
          ) : null
        }
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => {
          void query.refetch();
        }}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        ItemSeparatorComponent={separator}
        ListHeaderComponent={
          <AppHeader
            title="Payment history"
            subtitle="Transactions and payment references"
            showBack
          />
        }
        ListEmptyComponent={
          <EmptyState
            title="No payments yet"
            message="Completed payments will appear here."
            icon="receipt-outline"
          />
        }
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        windowSize={5}
      />
    </AppScreen>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { paddingBottom: spacing.huge },
  loading: { gap: spacing.lg },
  separator: { height: spacing.md },
});
