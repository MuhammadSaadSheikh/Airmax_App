import { NetworkError } from '@/services/api/errors';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  AppText,
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  OfflineBanner,
} from '@/components';
import {
  CurrentPlanCard,
  InternetHealthCard,
  NetworkStatusCard,
  QuickActionGrid,
  ServiceAlertCard,
  SpeedMetricCard,
  UsageSummaryCard,
  type QuickAction,
} from '@/features/customer/components';
import { environment } from '@/config/environment';
import { useCustomerNavigation } from '@/navigation';
import { useCurrentBill, useCustomerInvoices } from '@/services/billing';
import { CurrentBillCard } from '@/features/billing/components';
import { useCustomerProfile } from '@/services/customer';
import { dashboardAlerts, dashboardPlan } from '@/services/dashboard';
import { mockNetworkService } from '@/services/network';
import { notificationService } from '@/services/notifications/notificationService';
import { mapCurrentPackage } from '@/services/package';
import { queryKeys } from '@/services/query/queryKeys';
import { useCustomerSubscriptions } from '@/services/subscription';
import { useCustomerComplaints } from '@/services/support';
import { useAuthStore } from '@/store/auth.store';
import { animation, colors, radius, spacing, typography } from '@/theme';

export default function CustomerHomeScreen() {
  const navigation = useCustomerNavigation();
  const user = useAuthStore(state => state.user);
  const customerQuery = useCustomerProfile();
  const connectionId =
    customerQuery.data?.connectionId ?? user?.connectionId ?? 'unknown';
  const customerName = customerQuery.data?.name ?? user?.name;
  const customerId = customerQuery.data?.id;
  const subscriptionsQuery = useCustomerSubscriptions(customerId);
  const invoicesQuery = useCustomerInvoices(customerId);
  const bill = useCurrentBill(customerId);
  const complaintsQuery = useCustomerComplaints(customerId);

  const networkQuery = useQuery({
    queryKey: queryKeys.customerDashboard(connectionId),
    queryFn: () => mockNetworkService.getCustomerDashboard(connectionId),
    enabled: environment.useMockApi && Boolean(customerQuery.data),
    staleTime: 30_000,
  });
  const notificationsQuery = useQuery({
    queryKey: queryKeys.notifications(user?.id ?? connectionId),
    queryFn: () => notificationService.getNotifications(connectionId),
    staleTime: 30_000,
  });
  const unread =
    notificationsQuery.data?.filter(notification => !notification.isRead)
      .length ?? 0;
  const currentPackage = useMemo(
    () => mapCurrentPackage(subscriptionsQuery.data ?? []),
    [subscriptionsQuery.data],
  );
  const plan = useMemo(() => dashboardPlan(currentPackage), [currentPackage]);
  const alerts = useMemo(
    () => dashboardAlerts(invoicesQuery.data ?? [], complaintsQuery.data ?? []),
    [complaintsQuery.data, invoicesQuery.data],
  );
  const businessPending =
    customerQuery.isPending ||
    subscriptionsQuery.isPending ||
    invoicesQuery.isPending ||
    complaintsQuery.isPending;
  const businessError =
    customerQuery.isError ||
    subscriptionsQuery.isError ||
    invoicesQuery.isError ||
    complaintsQuery.isError;

  const runSpeedTest = useCallback(
    () => navigation.navigate('SpeedTest'),
    [navigation],
  );

  const goToPackages = useCallback(
    () => navigation.navigate('CustomerTabs', { screen: 'Packages' }),
    [navigation],
  );
  const goToPayment = useCallback(
    () => navigation.navigate('Payment'),
    [navigation],
  );

  // Four everyday tasks; the speed test needs network telemetry (mock only).
  const quickActions = useMemo<QuickAction[]>(
    () => [
      {
        id: 'pay-bill',
        label: 'Pay bill',
        icon: 'card-outline',
        onPress: goToPayment,
      },
      {
        id: 'complaint',
        label: 'Report issue',
        icon: 'chatbox-ellipses-outline',
        onPress: () => navigation.navigate('NewComplaint'),
      },
      {
        id: 'packages',
        label: 'Packages',
        icon: 'cube-outline',
        onPress: goToPackages,
      },
      environment.useMockApi
        ? {
            id: 'speed-test',
            label: 'Speed test',
            icon: 'speedometer-outline',
            onPress: runSpeedTest,
          }
        : {
            id: 'support',
            label: 'Help',
            icon: 'headset-outline',
            onPress: () =>
              navigation.navigate('CustomerTabs', { screen: 'Support' }),
          },
    ],
    [goToPackages, goToPayment, navigation, runSpeedTest],
  );

  return (
    <AppScreen contentContainerStyle={styles.screenContent}>
      <AppHeader
        title={`Hello, ${customerName?.split(' ')[0] ?? 'Customer'}`}
        subtitle={
          customerQuery.data?.connectionId
            ? `Connection ${customerQuery.data.connectionId}`
            : customerQuery.data
              ? `Account ${customerQuery.data.accountNumber}`
              : ' '
        }
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Notifications${unread ? `, ${unread} unread` : ''}`}
            onPress={() => navigation.navigate('Notifications')}
            style={({ pressed }) => [styles.bell, pressed && styles.pressed]}
          >
            <AppIcon
              name="notifications-outline"
              color={colors.text}
              size={23}
            />
            {unread > 0 ? (
              <View style={styles.count}>
                <AppText style={styles.countText}>{unread}</AppText>
              </View>
            ) : null}
          </Pressable>
        }
      />

      <OfflineBanner
        visible={[
          customerQuery.error,
          subscriptionsQuery.error,
          invoicesQuery.error,
          complaintsQuery.error,
          notificationsQuery.error,
        ].some(error => error instanceof NetworkError)}
        onRetry={() => {
          void customerQuery.refetch();
          if (customerId) {
            void subscriptionsQuery.refetch();
            void invoicesQuery.refetch();
            void complaintsQuery.refetch();
          }
          void notificationsQuery.refetch();
        }}
      />
      {customerQuery.isPending ? (
        <DashboardSkeleton />
      ) : customerQuery.isError || !customerQuery.data ? (
        <ErrorState
          title="Customer profile unavailable"
          message="We couldn’t verify your customer account."
          retry={() => void customerQuery.refetch()}
        />
      ) : (
        <Animated.View
          entering={FadeIn.duration(animation.duration.normal)}
          style={styles.dashboard}
        >
          {environment.useMockApi ? (
            networkQuery.isPending ? (
              <DashboardSkeleton />
            ) : networkQuery.isError || !networkQuery.data ? (
              <ErrorState
                title="Internet health unavailable"
                message="We couldn’t load the mock connection snapshot."
                retry={() => void networkQuery.refetch()}
              />
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open Internet Health Center"
                  onPress={() => navigation.navigate('InternetHealth')}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <InternetHealthCard network={networkQuery.data.network} />
                </Pressable>
                <SectionTitle
                  title="Network insights"
                  subtitle="Mock connected equipment snapshot"
                />
                <NetworkStatusCard network={networkQuery.data.network} />
                <SectionTitle
                  title="Speed information"
                  subtitle="Mock network snapshot"
                />
                <View style={styles.speedGrid}>
                  <SpeedMetricCard
                    label="Download"
                    value={networkQuery.data.speed.download}
                    unit="Mbps"
                    icon="arrow-down-outline"
                  />
                  <SpeedMetricCard
                    label="Upload"
                    value={networkQuery.data.speed.upload}
                    unit="Mbps"
                    icon="arrow-up-outline"
                    delay={animation.duration.instant}
                  />
                  <SpeedMetricCard
                    label="Ping"
                    value={networkQuery.data.speed.ping}
                    unit="ms"
                    icon="pulse-outline"
                    delay={animation.duration.fast}
                  />
                  <SpeedMetricCard
                    label="Jitter"
                    value={networkQuery.data.speed.jitter}
                    unit="ms"
                    icon="analytics-outline"
                    delay={animation.duration.normal}
                  />
                </View>
                <UsageSummaryCard usage={networkQuery.data.usage} />
              </>
            )
          ) : bill.data ? (
            <CurrentBillCard
              bill={bill.data}
              onPay={goToPayment}
              onInvoice={() =>
                navigation.navigate('InvoiceDetail', {
                  id: bill.data.invoice.id,
                })
              }
            />
          ) : null}

          <SectionTitle
            title="Quick actions"
            subtitle="What would you like to do?"
          />
          <QuickActionGrid actions={quickActions} />

          {businessPending ? (
            <DashboardSkeleton />
          ) : businessError ? (
            <ErrorState
              title="Account summary unavailable"
              message="We couldn’t load your package, billing or complaint summary."
              retry={() => {
                void subscriptionsQuery.refetch();
                void invoicesQuery.refetch();
                void complaintsQuery.refetch();
              }}
            />
          ) : (
            <>
              <SectionTitle title="Your package" subtitle="Speed and renewal" />
              {plan ? (
                <CurrentPlanCard
                  plan={plan}
                  onUpgrade={goToPackages}
                  onRenew={goToPayment}
                />
              ) : (
                <EmptyState
                  title="No current package"
                  message="No active or pending subscription is available."
                  icon="cube-outline"
                />
              )}
              <SectionTitle
                title="Updates"
                subtitle="Bills and complaints that need attention"
              />
              {alerts.length > 0 ? (
                <View style={styles.alerts}>
                  {alerts.map(serviceAlert => (
                    <ServiceAlertCard
                      key={serviceAlert.id}
                      alert={serviceAlert}
                    />
                  ))}
                </View>
              ) : (
                <EmptyState
                  title="All clear"
                  message="There are no payable bills or open complaints."
                  icon="shield-checkmark-outline"
                />
              )}
            </>
          )}
        </Animated.View>
      )}
    </AppScreen>
  );
}

function SectionTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <View style={styles.sectionHeader}>
      <AppText accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </AppText>
      <AppText style={styles.sectionSubtitle}>{subtitle}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContent: { paddingBottom: spacing.huge },
  dashboard: { gap: spacing.lg },
  bell: {
    width: spacing.huge + spacing.md,
    height: spacing.huge + spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: animation.opacity.pressed },
  count: {
    position: 'absolute',
    right: spacing.sm - 1,
    top: spacing.sm - 2,
    minWidth: spacing.lg,
    height: spacing.lg,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    color: colors.white,
    fontFamily: typography.sectionTitle.fontFamily,
    fontSize: typography.small.fontSize - 2,
  },
  sectionHeader: { marginTop: spacing.sm, gap: spacing.xs },
  sectionTitle: { ...typography.sectionTitle, color: colors.text },
  sectionSubtitle: { ...typography.small, color: colors.muted },
  speedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  alerts: { gap: spacing.md },
});
