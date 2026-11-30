import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { StyleSheet } from 'react-native';
import { AppHeader, AppScreen, AppText, PrimaryButton } from '@/components';
import {
  CustomerInformationForm,
  MockActionNotice,
} from '@/features/admin/components';
import {
  customerInformationSchema,
  type CustomerInformationValues,
} from '@/features/admin/customer.schema';
import type { AdminStackParamList } from '@/navigation';
import {
  adminActionPermissions,
  adminAuditEvents,
  runProtectedAdminAction,
} from '@/features/admin/security';
import { useAdminAudit } from '@/features/admin/security/useAdminAudit';
import { customersService } from '@/services/api';
import { invalidateAdminMutation, queryKeys } from '@/services/query';
import { colors, spacing, typography } from '@/theme';

type Props = NativeStackScreenProps<AdminStackParamList, 'CustomerCreate'>;

const emptyValues: CustomerInformationValues = {
  name: '',
  phone: '',
  email: '',
  address: '',
  cnic: '',
};

// The customer signs in with a phone OTP, so no password is set here.
export default function CustomerFormScreen({ navigation }: Props) {
  const queryClient = useQueryClient();
  const recordAudit = useAdminAudit();
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerInformationValues>({
    resolver: zodResolver(customerInformationSchema),
    defaultValues: emptyValues,
  });

  const mutation = useMutation({
    mutationFn: (values: CustomerInformationValues) =>
      runProtectedAdminAction(
        adminActionPermissions.createCustomer(),
        'create customer',
        'customers',
        () =>
          customersService.createCustomer({
            name: values.name,
            phone: values.phone,
            email: values.email || null,
            address: values.address || null,
            cnic: values.cnic || null,
            connectionId: null,
          }),
      ),
    onSuccess: async customer => {
      queryClient.setQueryData(
        queryKeys.adminCustomerDetail(customer.id),
        customer,
      );
      await invalidateAdminMutation(queryClient, 'customer');
      await recordAudit(
        adminAuditEvents.customerCreated(customer.id, customer.name),
      );
      navigation.replace('CustomerDetail', { id: customer.id });
    },
  });

  return (
    <AppScreen keyboardShouldPersistTaps="handled">
      <AppHeader
        title="Add customer"
        subtitle="The customer signs in with this phone number"
        showBack
      />
      <MockActionNotice />
      <CustomerInformationForm control={control} errors={errors} />
      {mutation.isError ? (
        <AppText accessibilityRole="alert" style={styles.error}>
          {mutation.error instanceof Error
            ? mutation.error.message
            : 'The customer could not be created.'}
        </AppText>
      ) : null}
      <PrimaryButton
        title="Create customer"
        icon="person-add-outline"
        loading={mutation.isPending}
        onPress={handleSubmit(values => mutation.mutate(values))}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  error: {
    ...typography.small,
    color: colors.danger,
    marginTop: spacing.sm,
  },
});
