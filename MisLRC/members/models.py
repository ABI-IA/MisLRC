from django.conf import settings
from django.db import models

# Create your models here.
class ArchivoLRC(models.Model):
    autor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="archivos")
    nombre = models.CharField(max_length=200)
    contenido = models.TextField()
    creado = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-creado"]

    def __str__(self):
        return self.nombre


class Usuario(models.Model):
    nombre = models.CharField(max_length=150, unique=True)
    correo = models.EmailField(max_length=254, unique=True, null=True, blank=True)
    contraseña = models.CharField(max_length=255)
    creado = models.DateTimeField(auto_now_add=True, null=True, blank=True)

    def __str__(self):
        return f"{self.nombre} ({self.correo or 'sin correo'})"


class RegistroPendiente(models.Model):
    username = models.CharField(max_length=150)
    email = models.EmailField(max_length=254)
    password = models.CharField(max_length=255)
    token = models.CharField(max_length=100, unique=True)
    creado = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Pendiente: {self.username} ({self.email})"
