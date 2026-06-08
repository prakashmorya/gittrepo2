from rest_framework import generics, views, status
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.http import HttpResponse
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from io import BytesIO
from reportlab.lib.pagesizes import A4, landscape
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from datetime import datetime

from .models import ActivityLog
from .serializers import ActivityLogSerializer
from apps.accounts.permissions import IsAdmin
from apps.loans.models import LoanApplication, Customer
from apps.institutions.models import Institution
from django.contrib.auth import get_user_model

CustomUser = get_user_model()


class ActivityLogListView(generics.ListAPIView):
    queryset = ActivityLog.objects.all()
    serializer_class = ActivityLogSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filterset_fields = ['action', 'model_name', 'user']
    search_fields = ['description', 'model_name']


class ExportExcelView(views.APIView):
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        export_type = request.query_params.get('type', 'loans')
        wb = Workbook()
        ws = wb.active
        ws.title = export_type.title()

        header_font = Font(bold=True, color='FFFFFF', size=12)
        header_fill = PatternFill(start_color='0F172A', end_color='0F172A', fill_type='solid')

        if export_type == 'loans':
            headers = ['S.No', 'Login Date', 'Customer', 'Bank/NBFC', 'Loan Type', 'Amount', 'Status', 'Created By', 'Created At']
            ws.append(headers)
            for col in range(1, len(headers) + 1):
                cell = ws.cell(row=1, column=col)
                cell.font = header_font
                cell.fill = header_fill
                cell.alignment = Alignment(horizontal='center')

            loans = LoanApplication.objects.select_related('customer', 'bank_nbfc', 'created_by').all()
            for loan in loans:
                ws.append([
                    loan.s_no,
                    str(loan.login_date or ''),
                    loan.customer.customer_name if loan.customer else '',
                    loan.bank_nbfc.institution_name if loan.bank_nbfc else '',
                    loan.loan_type or '',
                    float(loan.loan_amount) if loan.loan_amount else 0,
                    loan.status,
                    loan.created_by.name,
                    loan.created_at.strftime('%Y-%m-%d %H:%M:%S'),
                ])

        elif export_type == 'users':
            headers = ['Name', 'Email', 'Phone', 'Role', 'Status', 'Created At']
            ws.append(headers)
            for col in range(1, len(headers) + 1):
                cell = ws.cell(row=1, column=col)
                cell.font = header_font
                cell.fill = header_fill
                cell.alignment = Alignment(horizontal='center')

            for user in CustomUser.objects.all():
                ws.append([
                    user.name, user.email, user.phone,
                    user.role, 'Active' if user.is_active else 'Inactive',
                    user.created_at.strftime('%Y-%m-%d %H:%M:%S'),
                ])

        elif export_type == 'institutions':
            headers = ['Name', 'Type', 'Contact Person', 'Contact Email', 'Contact Phone', 'Status']
            ws.append(headers)
            for col in range(1, len(headers) + 1):
                cell = ws.cell(row=1, column=col)
                cell.font = header_font
                cell.fill = header_fill
                cell.alignment = Alignment(horizontal='center')

            for inst in Institution.objects.all():
                ws.append([
                    inst.institution_name, inst.get_type_display(),
                    inst.contact_person or '', inst.contact_email or '',
                    inst.contact_phone or '', 'Active' if inst.is_active else 'Inactive',
                ])

        for column in ws.columns:
            max_length = 0
            col_letter = column[0].column_letter
            for cell in column:
                if cell.value:
                    max_length = max(max_length, len(str(cell.value)))
            ws.column_dimensions[col_letter].width = min(max_length + 5, 50)

        response = HttpResponse(
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        filename = f"{export_type}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        wb.save(response)
        return response


class ExportPDFView(views.APIView):
    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        export_type = request.query_params.get('type', 'loans')
        buffer = BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=landscape(A4))
        elements = []
        styles = getSampleStyleSheet()

        if export_type == 'loans':
            data = [['S.No', 'Customer', 'Bank/NBFC', 'Loan Type', 'Amount', 'Status']]
            loans = LoanApplication.objects.select_related('customer', 'bank_nbfc')[:100]
            for loan in loans:
                data.append([
                    str(loan.s_no),
                    loan.customer.customer_name if loan.customer else '',
                    loan.bank_nbfc.institution_name if loan.bank_nbfc else '',
                    loan.loan_type or '',
                    f"₹{float(loan.loan_amount):,.2f}" if loan.loan_amount else '₹0',
                    loan.status.title(),
                ])

        elif export_type == 'users':
            data = [['Name', 'Email', 'Phone', 'Role']]
            for user in CustomUser.objects.all():
                data.append([user.name, user.email, user.phone, user.role])

        elif export_type == 'institutions':
            data = [['Name', 'Type', 'Contact Person', 'Phone']]
            for inst in Institution.objects.all():
                data.append([
                    inst.institution_name, inst.get_type_display(),
                    inst.contact_person or '', inst.contact_phone or '',
                ])
        else:
            return Response({'error': 'Invalid export type'}, status=status.HTTP_400_BAD_REQUEST)

        table = Table(data)
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.Color(0.0588, 0.0902, 0.1647)),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 10),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
            ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
            ('GRID', (0, 0), (-1, -1), 1, colors.black),
        ]))

        elements.append(table)
        doc.build(elements)
        buffer.seek(0)

        filename = f"{export_type}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.pdf"
        response = HttpResponse(buffer, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response
