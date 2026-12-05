import django_filters

from .models import LoanApplication, Lead


class LoanFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter(field_name='login_date', lookup_expr='gte')
    date_to = django_filters.DateFilter(field_name='login_date', lookup_expr='lte')
    min_amount = django_filters.NumberFilter(field_name='loan_amount', lookup_expr='gte')
    max_amount = django_filters.NumberFilter(field_name='loan_amount', lookup_expr='lte')

    class Meta:
        model = LoanApplication
        fields = ['status', 'product', 'loan_type', 'bank_nbfc', 'created_by', 'sourcing']


class LeadFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter(field_name='created_at', lookup_expr='date__gte')
    date_to = django_filters.DateFilter(field_name='created_at', lookup_expr='date__lte')
    min_amount = django_filters.NumberFilter(field_name='loan_amount', lookup_expr='gte')
    max_amount = django_filters.NumberFilter(field_name='loan_amount', lookup_expr='lte')

    class Meta:
        model = Lead
        fields = ['status', 'source', 'loan_product', 'priority', 'assigned_to', 'created_by']
