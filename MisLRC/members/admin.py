from django.contrib import admin
from .models import ArchivoLRC, Usuario, RegistroPendiente

@admin.register(ArchivoLRC)
class ArchivoLRCAdmin(admin.ModelAdmin):
    list_display = ('nombre', 'autor', 'creado')
    search_fields = ('nombre', 'autor__username', 'contenido')
    list_filter = ('creado',)

@admin.register(Usuario)
class UsuarioAdmin(admin.ModelAdmin):
    list_display = ('nombre', 'correo', 'creado')
    search_fields = ('nombre', 'correo')

@admin.register(RegistroPendiente)
class RegistroPendienteAdmin(admin.ModelAdmin):
    list_display = ('username', 'email', 'token', 'creado')
    search_fields = ('username', 'email', 'token')
