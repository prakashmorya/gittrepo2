from django.urls import path
from . import views

urlpatterns = [
    path('activity-logs/', views.ActivityLogListView.as_view(), name='activity-logs'),
    path('report-summary/', views.ReportSummaryView.as_view(), name='report-summary'),
    path('export/excel/', views.ExportExcelView.as_view(), name='export-excel'),
    path('export/pdf/', views.ExportPDFView.as_view(), name='export-pdf'),
]
