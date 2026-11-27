from django import forms
from django.contrib.auth.models import User
from .models import Usuario

class LoginForm(forms.Form):
    username = forms.CharField(
        label="Nombre de usuario",
        max_length=150,
        widget=forms.TextInput(attrs={
            'placeholder': 'Tu nombre de usuario',
            'autofocus': True,
            'autocomplete': 'username'
        })
    )
    email = forms.EmailField(
        label="Correo electrónico",
        widget=forms.EmailInput(attrs={
            'placeholder': 'tu@correo.com',
            'autocomplete': 'email'
        })
    )
    password = forms.CharField(
        label="Contraseña",
        widget=forms.PasswordInput(attrs={
            'placeholder': 'Tu contraseña',
            'autocomplete': 'current-password'
        })
    )


class RegistroForm(forms.Form):
    username = forms.CharField(
        label="Nombre de usuario",
        max_length=150,
        widget=forms.TextInput(attrs={'placeholder': 'Elige un nombre de usuario'})
    )
    email = forms.EmailField(
        label="Correo electrónico",
        widget=forms.EmailInput(attrs={'placeholder': 'tu@correo.com'})
    )
    password = forms.CharField(
        label="Contraseña",
        min_length=4,
        widget=forms.PasswordInput(attrs={'placeholder': 'Crea una contraseña'})
    )
    password_confirm = forms.CharField(
        label="Confirmar contraseña",
        min_length=4,
        widget=forms.PasswordInput(attrs={'placeholder': 'Repite tu contraseña'})
    )

    def clean_username(self):
        username = self.cleaned_data.get('username', '').strip()
        if User.objects.filter(username__iexact=username).exists() or Usuario.objects.filter(nombre__iexact=username).exists():
            raise forms.ValidationError("Este nombre de usuario ya está registrado.")
        return username

    def clean_email(self):
        email = self.cleaned_data.get('email', '').strip().lower()
        if User.objects.filter(email__iexact=email).exists() or Usuario.objects.filter(correo__iexact=email).exists():
            raise forms.ValidationError("Este correo electrónico ya está registrado.")
        return email

    def clean(self):
        cleaned_data = super().clean()
        p1 = cleaned_data.get("password")
        p2 = cleaned_data.get("password_confirm")
        if p1 and p2 and p1 != p2:
            self.add_error("password_confirm", "Las contraseñas no coinciden.")
        return cleaned_data


class AdminCrearUsuarioForm(forms.Form):
    username = forms.CharField(
        label="Nombre de usuario",
        max_length=150,
        widget=forms.TextInput(attrs={'placeholder': 'Nuevo usuario'})
    )
    email = forms.EmailField(
        label="Correo electrónico",
        widget=forms.EmailInput(attrs={'placeholder': 'correo@ejemplo.com'})
    )
    password = forms.CharField(
        label="Contraseña",
        min_length=4,
        widget=forms.PasswordInput(attrs={'placeholder': 'Contraseña'})
    )
    es_admin = forms.BooleanField(
        label="Otorgar permisos de administrador",
        required=False
    )

    def clean_username(self):
        username = self.cleaned_data.get('username', '').strip()
        if User.objects.filter(username__iexact=username).exists() or Usuario.objects.filter(nombre__iexact=username).exists():
            raise forms.ValidationError("Este nombre de usuario ya está registrado.")
        return username

    def clean_email(self):
        email = self.cleaned_data.get('email', '').strip().lower()
        if User.objects.filter(email__iexact=email).exists() or Usuario.objects.filter(correo__iexact=email).exists():
            raise forms.ValidationError("Este correo electrónico ya está registrado.")
        return email


class AdminEditarLetraForm(forms.Form):
    nombre = forms.CharField(
        label="Título del archivo (.lrc)",
        max_length=200,
        widget=forms.TextInput(attrs={'placeholder': 'ej. Artista - Canción.lrc'})
    )
    contenido = forms.CharField(
        label="Letra / Contenido LRC",
        widget=forms.Textarea(attrs={'rows': 16, 'placeholder': '[00:00.00] Letra sincronizada...'})
    )
