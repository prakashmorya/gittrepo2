@echo off

REM Start Django
start cmd /k "cd /d D:\COURSES-2\login_data_Crm\backend && python manage.py runserver 0.0.0.0:8000"

REM Start Vite
start cmd /k "cd /d D:\COURSES-2\login_data_Crm\frontend && npm install && npm run dev -- --host"

exit