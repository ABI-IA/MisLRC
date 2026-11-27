from django.urls import path
from . import views

urlpatterns = [
    path('', views.members, name='members'),
    path('crear/', views.crear, name='crear'),
    path('subir/', views.subir, name='subir'),
    path('explorar/', views.explorar, name='explorar'),
    path('reproductores/', views.reproductores, name='reproductores'),
    path('buscar/', views.buscar, name='buscar'),
    path('descargar/<int:pk>/', views.descargar, name='descargar'),
    path('guardar/', views.guardar, name='guardar'),
    path('registro/', views.registro, name='registro'),
    path('confirmar-correo/<str:token>/', views.confirmar_correo, name='confirmar_correo'),
    path('login/', views.login_usuario, name='login'),
    path('logout/', views.logout_usuario, name='logout'),
    path('panel-admin/', views.panel_admin, name='panel_admin'),
    path('panel-admin/crear-usuario/', views.admin_crear_usuario, name='admin_crear_usuario'),
    path('panel-admin/eliminar-usuario/<int:pk>/', views.admin_eliminar_usuario, name='admin_eliminar_usuario'),
    path('panel-admin/toggle-admin/<int:pk>/', views.admin_toggle_admin, name='admin_toggle_admin'),
    path('panel-admin/editar-letra/<int:pk>/', views.admin_editar_letra, name='admin_editar_letra'),
    path('panel-admin/eliminar-letra/<int:pk>/', views.admin_eliminar_letra, name='admin_eliminar_letra'),
]
