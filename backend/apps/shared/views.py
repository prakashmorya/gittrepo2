from rest_framework import generics, views, status
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.http import HttpResponse
from django.db.models import Count, Q, Sum
from django.conf import settings
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from io import BytesIO
from reportlab.lib.pagesizes import A4, landscape
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from datetime import datetime

from .models import ActivityLog
from .serializers import ActivityLogSerializer
from apps.accounts.permissions import IsAdmin
from apps.loans.models import LoanApplication, Customer, Lead
from apps.institutions.models import Institution
from django.contrib.auth import get_user_model

CustomUser = get_user_model()


def _is_true(value):
    return str(value).lower() in ('true', '1', 'yes', 'on')


def _is_admin(user):
    return bool(user.is_authenticated and user.role in ('admin', 'super_admin'))


def _has_full_access(user):
    return bool(user.is_authenticated and user.role in ('admin', 'super_admin', 'user'))


def _scope_loans(queryset, user):
    if _has_full_access(user):
        return queryset
    return queryset.filter(created_by=user)


def _scope_leads(queryset, user):
    if _has_full_access(user):
        return queryset
    return queryset.filter(assigned_to=user)


def _apply_loan_filters(queryset, params):
    if params.get('status'):
        queryset = queryset.filter(status=params['status'])
    if params.get('product'):
        queryset = queryset.filter(product=params['product'])
    if params.get('loan_type'):
        queryset = queryset.filter(loan_type=params['loan_type'])
    if params.get('bank_nbfc'):
        queryset = queryset.filter(bank_nbfc_id=params['bank_nbfc'])
    if params.get('created_by'):
        queryset = queryset.filter(created_by_id=params['created_by'])
    if params.get('sourcing'):
        queryset = queryset.filter(sourcing=params['sourcing'])
    if params.get('date_from'):
        queryset = queryset.filter(login_date__gte=params['date_from'])
    if params.get('date_to'):
        queryset = queryset.filter(login_date__lte=params['date_to'])
    if params.get('min_amount'):
        queryset = queryset.filter(loan_amount__gte=params['min_amount'])
    if params.get('max_amount'):
        queryset = queryset.filter(loan_amount__lte=params['max_amount'])
    search = params.get('search')
    if search:
        queryset = queryset.filter(
            Q(customer__customer_name__icontains=search)
            | Q(los_app_id__icontains=search)
            | Q(location__icontains=search)
            | Q(contact_no__icontains=search)
            | Q(created_by__name__icontains=search)
        )
    return queryset


def _apply_lead_filters(queryset, params):
    if params.get('status'):
        queryset = queryset.filter(status=params['status'])
    if params.get('source'):
        queryset = queryset.filter(source=params['source'])
    if params.get('loan_product'):
        queryset = queryset.filter(loan_product=params['loan_product'])
    if params.get('priority'):
        queryset = queryset.filter(priority=params['priority'])
    if params.get('assigned_to'):
        queryset = queryset.filter(assigned_to_id=params['assigned_to'])
    if params.get('created_by'):
        queryset = queryset.filter(created_by_id=params['created_by'])
    if params.get('date_from'):
        queryset = queryset.filter(created_at__date__gte=params['date_from'])
    if params.get('date_to'):
        queryset = queryset.filter(created_at__date__lte=params['date_to'])
    if params.get('min_amount'):
        queryset = queryset.filter(loan_amount__gte=params['min_amount'])
    if params.get('max_amount'):
        queryset = queryset.filter(loan_amount__lte=params['max_amount'])
    search = params.get('search')
    if search:
        queryset = queryset.filter(
            Q(lead_name__icontains=search)
            | Q(mobile__icontains=search)
            | Q(email__icontains=search)
            | Q(location__icontains=search)
        )
    return queryset


def _apply_user_filters(queryset, params):
    if params.get('role'):
        queryset = queryset.filter(role=params['role'])
    if params.get('is_active') not in (None, ''):
        queryset = queryset.filter(is_active=_is_true(params['is_active']))
    search = params.get('search')
    if search:
        queryset = queryset.filter(
            Q(name__icontains=search) | Q(email__icontains=search) | Q(phone__icontains=search)
        )
    return queryset


def _apply_institution_filters(queryset, params):
    if params.get('type'):
        queryset = queryset.filter(type=params['type'])
    if params.get('is_active') not in (None, ''):
        queryset = queryset.filter(is_active=_is_true(params['is_active']))
    search = params.get('search')
    if search:
        queryset = queryset.filter(
            Q(institution_name__icontains=search)
            | Q(contact_person__icontains=search)
            | Q(contact_email__icontains=search)
        )
    return queryset


class ActivityLogListView(generics.ListAPIView):
    queryset = ActivityLog.objects.all()
    serializer_class = ActivityLogSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filterset_fields = ['action', 'model_name', 'user']
    search_fields = ['description', 'model_name']


class ReportSummaryView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        export_type = request.query_params.get('type', 'loans')
        params = request.query_params

        if export_type == 'loans':
            queryset = _apply_loan_filters(
                _scope_loans(
                    LoanApplication.objects.select_related('customer', 'bank_nbfc', 'created_by'),
                    request.user,
                ),
                params,
            )
            total = queryset.aggregate(total_amount=Sum('loan_amount'))['total_amount'] or 0
            breakdown = {
                row['status']: row['count']
                for row in queryset.values('status').annotate(count=Count('s_no'))
            }
            return Response({
                'type': 'loans',
                'count': queryset.count(),
                'total_amount': float(total),
                'status_breakdown': breakdown,
            })

        if export_type == 'leads':
            queryset = _apply_lead_filters(
                _scope_leads(Lead.objects.all(), request.user),
                params,
            )
            total = queryset.aggregate(total_amount=Sum('loan_amount'))['total_amount'] or 0
            breakdown = {
                row['status']: row['count']
                for row in queryset.values('status').annotate(count=Count('id'))
            }
            return Response({
                'type': 'leads',
                'count': queryset.count(),
                'total_amount': float(total),
                'status_breakdown': breakdown,
            })

        if export_type == 'users':
            if not _is_admin(request.user):
                return Response({'error': 'Not allowed'}, status=status.HTTP_403_FORBIDDEN)
            queryset = _apply_user_filters(CustomUser.objects.all(), params)
            return Response({'type': 'users', 'count': queryset.count()})

        if export_type == 'institutions':
            if not _is_admin(request.user):
                return Response({'error': 'Not allowed'}, status=status.HTTP_403_FORBIDDEN)
            queryset = _apply_institution_filters(Institution.objects.all(), params)
            return Response({'type': 'institutions', 'count': queryset.count()})

        return Response({'error': 'Invalid report type'}, status=status.HTTP_400_BAD_REQUEST)


def _company_name():
    return getattr(settings, 'COMPANY_NAME', 'Loan Management System')


def _filter_summary(params):
    labels = {
        'status': 'Status', 'product': 'Product', 'loan_product': 'Product', 'loan_type': 'Loan Type',
        'bank_nbfc': 'Bank/NBFC', 'created_by': 'Created By', 'sourcing': 'Sourcing',
        'date_from': 'From', 'date_to': 'To', 'min_amount': 'Min Amt', 'max_amount': 'Max Amt',
        'source': 'Source', 'priority': 'Priority', 'assigned_to': 'Assigned To', 'role': 'Role',
        'is_active': 'Active', 'type': 'Type', 'search': 'Search',
    }
    parts = []
    for key, label in labels.items():
        value = params.get(key)
        if value not in (None, ''):
            parts.append(f"{label}: {value}")
    return ' | '.join(parts) if parts else 'All records'


class ExportExcelView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        export_type = request.query_params.get('type', 'loans')
        params = request.query_params
        if export_type in ('users', 'institutions') and not _is_admin(request.user):
            return Response({'error': 'Not allowed'}, status=status.HTTP_403_FORBIDDEN)
        wb = Workbook()
        ws = wb.active
        ws.title = export_type.title()[:31]

        brand_fill = PatternFill(start_color='1E3A5F', end_color='1E3A5F', fill_type='solid')
        accent_fill = PatternFill(start_color='F97316', end_color='F97316', fill_type='solid')
        header_fill = PatternFill(start_color='0F2744', end_color='0F2744', fill_type='solid')
        alt_fill = PatternFill(start_color='F8FAFC', end_color='F8FAFC', fill_type='solid')
        title_font = Font(bold=True, color='FFFFFF', size=14)
        meta_font = Font(color='E2E8F0', size=10)
        header_font = Font(bold=True, color='FFFFFF', size=11)
        body_font = Font(size=10, color='1F2937')
        thin = Side(style='thin', color='CBD5E1')
        border = Border(left=thin, right=thin, top=thin, bottom=thin)

        if export_type == 'loans':
            headers = [
                'S.No', 'Login Date', 'Customer', 'Mobile', 'Email', 'Location',
                'Bank/NBFC', 'Product', 'Loan Type', 'Amount', 'Status', 'Sourcing',
                'Created By', 'LOS ID', 'Created At',
            ]
            rows = []
            for loan in _apply_loan_filters(
                _scope_loans(
                    LoanApplication.objects.select_related('customer', 'bank_nbfc', 'created_by'),
                    request.user,
                ),
                params,
            ):
                rows.append([
                    loan.s_no,
                    str(loan.login_date or ''),
                    loan.customer.customer_name if loan.customer else '',
                    loan.contact_no or (loan.customer.mobile if loan.customer else ''),
                    loan.customer.email if loan.customer and loan.customer.email else '',
                    loan.location or (loan.customer.city if loan.customer else ''),
                    loan.bank_nbfc.institution_name if loan.bank_nbfc else '',
                    loan.get_product_display() if loan.product else '',
                    loan.loan_type or '',
                    float(loan.loan_amount) if loan.loan_amount else 0,
                    loan.get_status_display(),
                    loan.get_sourcing_display() if loan.sourcing else '',
                    loan.created_by.name if loan.created_by else '',
                    loan.los_app_id or '',
                    loan.created_at.strftime('%Y-%m-%d %H:%M'),
                ])

        elif export_type == 'leads':
            headers = [
                'Lead ID', 'Lead Name', 'Mobile', 'Email', 'Location', 'Product',
                'Amount', 'Source', 'Status', 'Priority', 'Assigned To', 'Created By',
                'Follow Up', 'Created At', 'Notes',
            ]
            rows = []
            for lead in _apply_lead_filters(
                _scope_leads(
                    Lead.objects.select_related('assigned_to', 'created_by'),
                    request.user,
                ),
                params,
            ):
                rows.append([
                    lead.id,
                    lead.lead_name,
                    lead.mobile or '',
                    lead.email or '',
                    lead.location or '',
                    lead.get_loan_product_display() if lead.loan_product else '',
                    float(lead.loan_amount) if lead.loan_amount else 0,
                    lead.get_source_display() if lead.source else '',
                    lead.get_status_display(),
                    lead.get_priority_display(),
                    lead.assigned_to.name if lead.assigned_to else '',
                    lead.created_by.name if lead.created_by else '',
                    str(lead.follow_up_date or ''),
                    lead.created_at.strftime('%Y-%m-%d %H:%M'),
                    (lead.notes or '')[:120],
                ])

        elif export_type == 'users':
            headers = ['Name', 'Email', 'Phone', 'Role', 'Status', 'Last Login', 'Created At']
            rows = []
            for user in _apply_user_filters(CustomUser.objects.all(), params):
                rows.append([
                    user.name, user.email, user.phone or '',
                    user.get_role_display() if hasattr(user, 'get_role_display') else user.role,
                    'Active' if user.is_active else 'Inactive',
                    user.last_login.strftime('%Y-%m-%d %H:%M') if user.last_login else '',
                    user.created_at.strftime('%Y-%m-%d %H:%M'),
                ])

        elif export_type == 'institutions':
            headers = ['Name', 'Type', 'Contact Person', 'Contact Email', 'Contact Phone', 'Address', 'Status', 'Created At']
            rows = []
            for inst in _apply_institution_filters(Institution.objects.all(), params):
                rows.append([
                    inst.institution_name,
                    inst.get_type_display() if hasattr(inst, 'get_type_display') else inst.type,
                    inst.contact_person or '',
                    inst.contact_email or '',
                    inst.contact_phone or '',
                    (inst.address or '')[:120],
                    'Active' if inst.is_active else 'Inactive',
                    inst.created_at.strftime('%Y-%m-%d %H:%M') if hasattr(inst, 'created_at') and inst.created_at else '',
                ])
        else:
            return Response({'error': 'Invalid export type'}, status=status.HTTP_400_BAD_REQUEST)

        total_cols = len(headers)
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=total_cols)
        title_cell = ws.cell(row=1, column=1, value=_company_name())
        title_cell.font = title_font
        title_cell.fill = brand_fill
        title_cell.alignment = Alignment(horizontal='left', vertical='center')
        ws.row_dimensions[1].height = 28
        for col in range(2, total_cols + 1):
            ws.cell(row=1, column=col).fill = brand_fill

        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=total_cols)
        meta = f"{export_type.title()} Report  |  Generated: {datetime.now().strftime('%d %b %Y, %H:%M')}  |  Records: {len(rows)}  |  Filters: {_filter_summary(params)}"
        meta_cell = ws.cell(row=2, column=1, value=meta)
        meta_cell.font = meta_font
        meta_cell.fill = brand_fill
        meta_cell.alignment = Alignment(horizontal='left', vertical='center', wrap_text=True)
        ws.row_dimensions[2].height = 20
        for col in range(2, total_cols + 1):
            ws.cell(row=2, column=col).fill = brand_fill

        # accent strip
        for col in range(1, total_cols + 1):
            cell = ws.cell(row=3, column=col, value='')
            cell.fill = accent_fill
        ws.row_dimensions[3].height = 4

        header_row = 4
        for col, header in enumerate(headers, start=1):
            cell = ws.cell(row=header_row, column=col, value=header)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
            cell.border = border
        ws.row_dimensions[header_row].height = 22
        ws.freeze_panes = ws.cell(row=header_row + 1, column=1)
        ws.auto_filter.ref = f"A{header_row}:{ws.cell(row=header_row, column=total_cols).coordinate}"

        for row_idx, row in enumerate(rows, start=header_row + 1):
            for col_idx, value in enumerate(row, start=1):
                cell = ws.cell(row=row_idx, column=col_idx, value=value)
                cell.font = body_font
                cell.border = border
                cell.alignment = Alignment(vertical='top')
                if row_idx % 2 == 0:
                    cell.fill = alt_fill
                if isinstance(value, (int, float)) and headers[col_idx - 1].lower() in ('amount', 's.no', 'lead id'):
                    cell.number_format = '#,##0.00' if headers[col_idx - 1].lower() == 'amount' else '0'
                    cell.alignment = Alignment(horizontal='right', vertical='top')

        for col_idx, header in enumerate(headers, start=1):
            max_length = len(str(header))
            col_letter = ws.cell(row=header_row, column=col_idx).column_letter
            for row in ws.iter_rows(min_row=header_row + 1, max_row=min(ws.max_row, header_row + 200), min_col=col_idx, max_col=col_idx):
                for cell in row:
                    if cell.value:
                        max_length = max(max_length, len(str(cell.value)))
            ws.column_dimensions[col_letter].width = min(max(max_length + 2, 12), 38)

        response = HttpResponse(
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        filename = f"{_company_name().replace(' ', '_').lower()}_{export_type}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        wb.save(response)
        return response


class ExportPDFView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        export_type = request.query_params.get('type', 'loans')
        params = request.query_params
        if export_type in ('users', 'institutions') and not _is_admin(request.user):
            return Response({'error': 'Not allowed'}, status=status.HTTP_403_FORBIDDEN)
        buffer = BytesIO()
        doc = SimpleDocTemplate(
            buffer, pagesize=landscape(A4),
            leftMargin=24, rightMargin=24, topMargin=24, bottomMargin=24,
        )
        elements = []
        styles = getSampleStyleSheet()
        company = _company_name()

        brand = colors.HexColor('#1E3A5F')
        accent = colors.HexColor('#F97316')
        header_text = colors.white
        row_alt = colors.HexColor('#F8FAFC')
        row_bg = colors.white
        grid = colors.HexColor('#CBD5E1')
        muted = colors.HexColor('#475569')

        title_style = ParagraphStyle('ReportTitle', parent=styles['Title'], fontSize=20, leading=24, textColor=brand, spaceAfter=2)
        company_style = ParagraphStyle('Company', parent=styles['Normal'], fontSize=11, leading=14, textColor=accent, spaceAfter=10, fontName='Helvetica-Bold')
        meta_style = ParagraphStyle('Meta', parent=styles['Normal'], fontSize=8, leading=10, textColor=muted, spaceAfter=10)

        def P(value, size=7, bold=False, color=colors.HexColor('#111827'), align='left'):
            safe = str(value or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
            face = 'Helvetica-Bold' if bold else 'Helvetica'
            return Paragraph(f"<font name='{face}' size='{size}' color='{color.hexval()}'>{safe}</font>", ParagraphStyle(
                'c', parent=styles['Normal'], fontSize=size, leading=size + 2, alignment={'left': 0, 'center': 1, 'right': 2}.get(align, 0),
            ))

        if export_type == 'loans':
            headers = ['S.No', 'Login Date', 'Customer', 'Mobile', 'Email', 'Bank/NBFC', 'Product', 'Loan Type', 'Amount', 'Status', 'Sourcing', 'Created By']
            rows = []
            for loan in _apply_loan_filters(
                _scope_loans(
                    LoanApplication.objects.select_related('customer', 'bank_nbfc', 'created_by'),
                    request.user,
                ),
                params,
            )[:1000]:
                rows.append([
                    loan.s_no,
                    str(loan.login_date or ''),
                    loan.customer.customer_name if loan.customer else '',
                    loan.contact_no or (loan.customer.mobile if loan.customer else ''),
                    (loan.customer.email if loan.customer and loan.customer.email else '')[:28],
                    loan.bank_nbfc.institution_name if loan.bank_nbfc else '',
                    loan.get_product_display() if loan.product else '',
                    loan.loan_type or '',
                    f"Rs. {float(loan.loan_amount):,.0f}" if loan.loan_amount else 'Rs. 0',
                    loan.get_status_display(),
                    loan.get_sourcing_display() if loan.sourcing else '',
                    loan.created_by.name if loan.created_by else '',
                ])
            col_widths = [32, 55, 85, 62, 95, 85, 70, 60, 62, 55, 55, 75]

        elif export_type == 'leads':
            headers = ['ID', 'Lead Name', 'Mobile', 'Email', 'Location', 'Product', 'Amount', 'Source', 'Status', 'Priority', 'Assigned To', 'Follow Up']
            rows = []
            for lead in _apply_lead_filters(
                _scope_leads(
                    Lead.objects.select_related('assigned_to', 'created_by'),
                    request.user,
                ),
                params,
            )[:1000]:
                rows.append([
                    lead.id,
                    lead.lead_name,
                    lead.mobile or '',
                    (lead.email or '')[:28],
                    (lead.location or '')[:20],
                    lead.get_loan_product_display() if lead.loan_product else '',
                    f"Rs. {float(lead.loan_amount):,.0f}" if lead.loan_amount else 'Rs. 0',
                    lead.get_source_display() if lead.source else '',
                    lead.get_status_display(),
                    lead.get_priority_display(),
                    lead.assigned_to.name if lead.assigned_to else '',
                    str(lead.follow_up_date or ''),
                ])
            col_widths = [28, 80, 62, 95, 65, 70, 62, 50, 55, 50, 75, 55]

        elif export_type == 'users':
            headers = ['Name', 'Email', 'Phone', 'Role', 'Status', 'Last Login', 'Created At']
            rows = []
            for user in _apply_user_filters(CustomUser.objects.all(), params):
                rows.append([
                    user.name,
                    user.email,
                    user.phone or '',
                    user.get_role_display() if hasattr(user, 'get_role_display') else user.role,
                    'Active' if user.is_active else 'Inactive',
                    user.last_login.strftime('%Y-%m-%d %H:%M') if user.last_login else '-',
                    user.created_at.strftime('%Y-%m-%d %H:%M'),
                ])
            col_widths = [120, 170, 90, 90, 60, 100, 100]

        elif export_type == 'institutions':
            headers = ['Name', 'Type', 'Contact Person', 'Contact Email', 'Contact Phone', 'Address', 'Status']
            rows = []
            for inst in _apply_institution_filters(Institution.objects.all(), params):
                rows.append([
                    inst.institution_name,
                    inst.get_type_display() if hasattr(inst, 'get_type_display') else inst.type,
                    inst.contact_person or '',
                    inst.contact_email or '',
                    inst.contact_phone or '',
                    (inst.address or '')[:45],
                    'Active' if inst.is_active else 'Inactive',
                ])
            col_widths = [130, 55, 100, 140, 85, 170, 55]
        else:
            return Response({'error': 'Invalid export type'}, status=status.HTTP_400_BAD_REQUEST)

        generated = datetime.now().strftime('%d %b %Y, %H:%M')
        filter_text = _filter_summary(params)

        elements.append(Paragraph(company, company_style))
        elements.append(Paragraph(f"{export_type.title()} Report", title_style))
        elements.append(Paragraph(f"Generated: {generated} &nbsp;|&nbsp; Records: {len(rows)} &nbsp;|&nbsp; Filters: {filter_text.replace('&', '&amp;').replace('<','&lt;').replace('>','&gt;')}", meta_style))

        data = [[P(h, size=7.5, bold=True, color=header_text, align='center') for h in headers]]
        for row in rows:
            data.append([P(cell, size=7, color=colors.HexColor('#1F2937')) for cell in row])

        if len(data) == 1:
            data.append([P('No records found for selected filters.', size=8, color=muted)] + [P('') for _ in headers[1:]])

        table = Table(data, colWidths=col_widths, repeatRows=1)
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), brand),
            ('TEXTCOLOR', (0, 0), (-1, 0), header_text),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 8),
            ('ALIGN', (0, 0), (-1, 0), 'CENTER'),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [row_bg, row_alt]),
            ('GRID', (0, 0), (-1, -1), 0.5, grid),
            ('LINEBELOW', (0, 0), (-1, 0), 2, accent),
            ('TOPPADDING', (0, 0), (-1, -1), 5),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
        ]))

        # Right-align amount column when present
        for idx, h in enumerate(headers):
            if h.lower() == 'amount':
                table.setStyle(TableStyle([('ALIGN', (idx, 1), (idx, -1), 'RIGHT')]))

        elements.append(table)
        doc.build(elements)
        buffer.seek(0)

        filename = f"{company.replace(' ', '_').lower()}_{export_type}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.pdf"
        response = HttpResponse(buffer, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response
