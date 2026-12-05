from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.conf import settings
from django.db.models import Count, Sum, Q
from django.db.models.functions import Coalesce, TruncMonth
from django.shortcuts import get_object_or_404
from rest_framework import generics, views, status, filters
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django_filters.rest_framework import DjangoFilterBackend
from django.utils import timezone
from datetime import date, timedelta

from .models import Customer, LoanApplication, LoanNote, LoanStatusHistory, Lead
from .serializers import (
    CustomerSerializer, CustomerListSerializer,
    LoanApplicationListSerializer, LoanApplicationDetailSerializer,
    LoanStatusUpdateSerializer, LoanNoteSerializer, LoanNoteCreateSerializer,
    LeadSerializer,
)
from .filters import LoanFilter, LeadFilter
from apps.accounts.permissions import IsAdmin, IsOwnerOrAdmin
from apps.institutions.models import Institution

CustomUser = get_user_model()

FULL_ACCESS_ROLES = ['admin', 'super_admin', 'user']


class CustomerListCreateView(generics.ListCreateAPIView):
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['customer_name', 'mobile', 'email', 'pan_number', 'aadhaar_number']
    ordering_fields = ['customer_name', 'created_at']

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return CustomerSerializer
        return CustomerListSerializer

    def get_queryset(self):
        user = self.request.user
        if user.role in FULL_ACCESS_ROLES:
            return Customer.objects.all()
        return Customer.objects.filter(created_by=user)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class CustomerDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        obj = super().get_object()
        user = self.request.user
        if user.role in FULL_ACCESS_ROLES or obj.created_by_id == user.id:
            return obj
        if self.request.method in ('PUT', 'PATCH') and obj.loans.filter(created_by=user).exists():
            return obj
        self.permission_denied(self.request, message='You do not have permission to perform this action.')


class LoanApplicationListCreateView(generics.ListCreateAPIView):
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = LoanFilter
    search_fields = [
        'customer__customer_name', 'los_app_id', 'location',
        'contact_no', 'vehicle_no', 'remarks',
    ]
    ordering_fields = ['created_at', 'loan_amount', 'status', 's_no', 'login_date']

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return LoanApplicationDetailSerializer
        return LoanApplicationListSerializer

    def get_queryset(self):
        user = self.request.user
        queryset = LoanApplication.objects.select_related(
            'customer', 'bank_nbfc', 'created_by'
        )
        mine = self.request.query_params.get('mine')
        if str(mine).lower() in ('1', 'true', 'yes', 'on'):
            return queryset.filter(created_by=user)
        if user.role in FULL_ACCESS_ROLES:
            return queryset
        return queryset.filter(created_by=user)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class LoanApplicationDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated, IsOwnerOrAdmin]
    serializer_class = LoanApplicationDetailSerializer

    def get_queryset(self):
        user = self.request.user
        queryset = LoanApplication.objects.select_related(
            'customer', 'bank_nbfc', 'created_by'
        ).prefetch_related('status_history', 'notes__created_by', 'documents')
        if user.role in FULL_ACCESS_ROLES:
            return queryset
        return queryset.filter(created_by=user)


class LoanStatusUpdateView(generics.UpdateAPIView):
    serializer_class = LoanStatusUpdateSerializer
    permission_classes = [IsAuthenticated, IsOwnerOrAdmin]

    def get_queryset(self):
        user = self.request.user
        if user.role in FULL_ACCESS_ROLES:
            return LoanApplication.objects.all()
        return LoanApplication.objects.filter(created_by=user)


class LoanNoteListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return LoanNoteCreateSerializer
        return LoanNoteSerializer

    def get_queryset(self):
        loan_id = self.kwargs.get('loan_id')
        user = self.request.user
        if user.role in FULL_ACCESS_ROLES:
            return LoanNote.objects.filter(loan_id=loan_id)
        return LoanNote.objects.filter(loan_id=loan_id, loan__created_by=user)

    def perform_create(self, serializer):
        loan_id = self.kwargs.get('loan_id')
        loan = LoanApplication.objects.get(s_no=loan_id)
        serializer.save(loan=loan, created_by=self.request.user)


class LeadListCreateView(generics.ListCreateAPIView):
    serializer_class = LeadSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = LeadFilter
    search_fields = ['lead_name', 'mobile', 'email', 'location', 'remarks']
    ordering_fields = ['created_at', 'follow_up_date', 'loan_amount', 'lead_name', 'status']

    def get_queryset(self):
        user = self.request.user
        queryset = Lead.objects.select_related(
            'assigned_to', 'created_by', 'customer', 'converted_loan'
        )
        if user.role in FULL_ACCESS_ROLES:
            return queryset
        return queryset.filter(assigned_to=user)

    def perform_create(self, serializer):
        user = self.request.user
        assigned_to = serializer.validated_data.get('assigned_to')
        if user.role not in FULL_ACCESS_ROLES:
            serializer.save(created_by=user, assigned_to=None)
        else:
            serializer.save(created_by=user, assigned_to=assigned_to)


class LeadDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = LeadSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        queryset = Lead.objects.select_related(
            'assigned_to', 'created_by', 'customer', 'converted_loan'
        )
        if user.role in FULL_ACCESS_ROLES:
            return queryset
        return queryset.filter(assigned_to=user)

    def perform_update(self, serializer):
        user = self.request.user
        if user.role in FULL_ACCESS_ROLES:
            serializer.save()
        else:
            serializer.save(assigned_to=serializer.instance.assigned_to)


class LeadConvertView(views.APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        user = request.user
        lead = get_object_or_404(Lead.objects.select_related('customer'), pk=pk)

        if user.role not in FULL_ACCESS_ROLES and lead.assigned_to_id != user.id:
            return Response({'error': 'Not allowed'}, status=status.HTTP_403_FORBIDDEN)
        if lead.converted_loan_id:
            return Response(
                {'error': 'Lead already converted', 'loan': lead.converted_loan.s_no},
                status=status.HTTP_400_BAD_REQUEST,
            )

        bank_id = request.data.get('bank_nbfc_id')
        if not bank_id:
            return Response({'error': 'bank_nbfc_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        institution = Institution.objects.filter(id=bank_id).first()
        if not institution:
            return Response({'error': 'Institution not found'}, status=status.HTTP_400_BAD_REQUEST)

        customer = lead.customer
        if not customer:
            customer = Customer.objects.filter(mobile=lead.mobile).first() if lead.mobile else None
            if not customer:
                customer = Customer.objects.create(
                    customer_name=lead.lead_name,
                    mobile=lead.mobile or '',
                    email=lead.email,
                    address=lead.location,
                    created_by=user,
                )

        product = request.data.get('product') or lead.loan_product
        loan = LoanApplication.objects.create(
            login_date=request.data.get('login_date') or timezone.localdate(),
            location=lead.location,
            contact_no=lead.mobile,
            product=product or None,
            customer=customer,
            bank_nbfc=institution,
            loan_type=request.data.get('loan_type') or None,
            loan_amount=request.data.get('loan_amount') or lead.loan_amount,
            tenure=request.data.get('tenure') or None,
            interest_rate=request.data.get('interest_rate') or None,
            status='pending',
            remarks=request.data.get('remarks') or f'Created from lead #{lead.id}',
            sourcing=lead.source if lead.source else None,
            created_by=user,
        )
        LoanStatusHistory.objects.create(
            loan=loan,
            old_status=None,
            new_status='pending',
            changed_by=user,
            remarks=f'Converted from lead #{lead.id}',
        )

        lead.customer = customer
        lead.converted_loan = loan
        lead.status = 'converted'
        lead.save(update_fields=['customer', 'converted_loan', 'status', 'updated_at'])

        return Response(
            LoanApplicationDetailSerializer(loan, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class SendStatusEmailView(views.APIView):
    permission_classes = [IsAuthenticated, IsOwnerOrAdmin]

    def post(self, request, pk):
        try:
            loan = LoanApplication.objects.select_related('customer', 'bank_nbfc').get(pk=pk)
        except LoanApplication.DoesNotExist:
            return Response({'error': 'Loan not found'}, status=status.HTTP_404_NOT_FOUND)

        from_email = request.data.get('from_email', settings.DEFAULT_FROM_EMAIL)
        to_email = request.data.get('to_email', loan.customer.email if loan.customer else None)

        if not to_email:
            return Response({'error': 'Recipient email is required'}, status=status.HTTP_400_BAD_REQUEST)

        subject = f'Loan #{loan.s_no} - Status Update'
        message = (
            f"Dear {loan.customer.customer_name if loan.customer else 'Customer'},\n\n"
            f"Your loan application #{loan.s_no} status has been updated.\n\n"
            f"Current Status: {loan.get_status_display()}\n"
            f"Remarks: {loan.remarks or 'N/A'}\n\n"
            f"Loan Details:\n"
            f"- Product: {loan.get_product_display() if loan.product else 'N/A'}\n"
            f"- Loan Amount: ₹{loan.loan_amount}\n"
            f"- Bank/NBFC: {loan.bank_nbfc or 'N/A'}\n\n"
            f"Thank you."
        )

        try:
            send_mail(subject, message, from_email, [to_email])
            return Response({'message': 'Email sent successfully'})
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class DashboardStatsView(views.APIView):
    def get(self, request):
        user = request.user
        if user.role in FULL_ACCESS_ROLES:
            loans = LoanApplication.objects.all()
            total_users = CustomUser.objects.count() if user.role in ['admin', 'super_admin'] else None
        else:
            loans = LoanApplication.objects.filter(created_by=user)
            total_users = None

        total_loans = loans.count()
        approved = loans.filter(status='approved').count()
        rejected = loans.filter(status='rejected').count()
        pending = loans.filter(status='pending').count()
        in_review = loans.filter(status='in_review').count()
        disbursed = loans.filter(status='disbursed').count()

        total_amount = loans.aggregate(Sum('loan_amount'))['loan_amount__sum'] or 0

        recent_loans = loans.order_by('-created_at')[:5]
        recent_data = LoanApplicationListSerializer(recent_loans, many=True).data

        status_breakdown = {
            row['status']: row['count']
            for row in loans.values('status').annotate(count=Count('s_no'))
        }

        monthly_stats = []
        today = timezone.localdate().replace(day=1)
        for i in range(6):
            year = today.year
            month = today.month - i
            while month <= 0:
                month += 12
                year -= 1
            month_start = date(year, month, 1)
            monthly_stats.append({
                'month': month_start.strftime('%B %Y'),
                'count': 0,
                'amount': 0.0,
            })

        start_date = None
        for i in range(6):
            year = today.year
            month = today.month - i
            while month <= 0:
                month += 12
                year -= 1
            if i == 5:
                start_date = date(year, month, 1)
        monthly_source = loans.annotate(
            effective_date=Coalesce('login_date', 'created_at__date')
        ).filter(effective_date__gte=start_date)
        monthly_rows = (
            monthly_source
            .annotate(month=TruncMonth('effective_date'))
            .values('month')
            .annotate(count=Count('s_no'), amount=Sum('loan_amount'))
            .order_by('month')
        )
        month_map = {item['month']: item for item in monthly_stats}
        for row in monthly_rows:
            key = row['month'].strftime('%B %Y')
            if key in month_map:
                month_map[key]['count'] = row['count']
                month_map[key]['amount'] = float(row['amount'] or 0)

        data = {
            'total_loans': total_loans,
            'approved': approved,
            'rejected': rejected,
            'pending': pending,
            'in_review': in_review,
            'disbursed': disbursed,
            'total_amount': float(total_amount),
            'recent_loans': recent_data,
            'monthly_stats': monthly_stats,
            'status_breakdown': status_breakdown,
        }

        if total_users is not None:
            data['total_users'] = total_users

        return Response(data)
