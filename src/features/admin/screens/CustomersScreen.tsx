import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  EmptyState,
  ErrorState,
} from '@/components';
import {
  CustomerFilterBar,
  CustomerListItem,
  CustomerListSkeleton,
} from '@/features/admin/components';
import { useAdminNavigation } from '@/navigation';
import { customersService } from '@/services/api';
import type {
  AdminCustomerListItem,
  CustomerStatusFilter,
} from '@/services/api/customers.models';
import { queryKeys } from '@/services/query';
import { animation, colors, radius, spacing } from '@/theme';

export default function CustomersScreen() {
  const navigation = useAdminNavigation();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<CustomerStatusFilter>('all');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const customersQuery = useQuery({
    queryKey: queryKeys.adminCustomerList(debouncedSearch),
    queryFn: () => customersService.list({ search: debouncedSearch }),
  });

  const customers = useMemo(
    () =>
      status === 'all'
        ? (customersQuery.data ?? [])
        : (customersQuery.data ?? []).filter(
            customer => customer.status === status,
          ),
    [customersQuery.data, status],
  );

  const renderCustomer = useCallback(
    ({ item }: { item: AdminCustomerListItem }) => (
      <CustomerListItem
        customer={item}
        onPress={() => navigation.navigate('CustomerDetail', { id: item.id })}
      />
    ),
    [navigation],
  );

  return (
    <AppScreen scroll={false} contentContainerStyle={styles.screen}>
      <AppHeader
        title="Customer operations"
        subtitle="Accounts, connections and service status"
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add customer"
            onPress={() => navigation.navigate('CustomerCreate')}
            style={({ pressed }) => [styles.add, pressed && styles.pressed]}
          >
            <AppIcon name="add" color={colors.textOnAccent} size={25} />
          </Pressable>
        }
      />
      {customersQuery.isPending ? (
        <CustomerListSkeleton />
      ) : customersQuery.isError ? (
        <ErrorState
          title="Customers unavailable"
          message="We couldn’t load customer operations data."
          retry={() => void customersQuery.refetch()}
        />
      ) : (
        <FlatList
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <CustomerFilterBar
                search={search}
                status={status}
                onSearchChange={setSearch}
                onStatusChange={setStatus}
              />
            </View>
          }
          style={styles.flatList}
          data={customers}
          keyExtractor={item => item.id}
          renderItem={renderCustomer}
          ItemSeparatorComponent={ListSeparator}
          ListEmptyComponent={
            <EmptyState
              title="No customers found"
              message="Try a different search or status filter."
              icon="people-outline"
            />
          }
          contentContainerStyle={[
            styles.list,
            customers.length === 0 && styles.emptyList,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshing={customersQuery.isRefetching}
          onRefresh={() => void customersQuery.refetch()}
          initialNumToRender={10}
          windowSize={7}
        />
      )}
    </AppScreen>
  );
}

function ListSeparator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  listHeader: { gap: spacing.md, marginBottom: spacing.md },
  screen: { flex: 1 },
  add: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: animation.opacity.pressed },
  flatList: { flex: 1 },
  list: { paddingBottom: spacing.huge },
  emptyList: { flexGrow: 1 },
  separator: { height: spacing.md },
});
