from django.core.management.base import BaseCommand
from django.contrib.auth.models import User
from members.models import Usuario

class Command(BaseCommand):
    help = 'Crea o promueve un usuario a Administrador / Superusuario en MisLRC'

    def add_arguments(self, parser):
        parser.add_argument('--username', type=str, default='admin', help='Nombre de usuario')
        parser.add_argument('--email', type=str, default='admin@mislrc.com', help='Correo electrónico')
        parser.add_argument('--password', type=str, default='admin123', help='Contraseña para iniciar sesión en la web')
        parser.add_argument('--force', action='store_true', help='Reasigna el correo si ya estaba en uso por otro usuario')

    def handle(self, *args, **options):
        username = options['username'].strip()
        email = options['email'].strip().lower()
        password = options['password']
        force = options.get('force', False)

        # Verificar si otro usuario ya tiene este correo
        email_owner = User.objects.filter(email__iexact=email).exclude(username__iexact=username).first()
        if email_owner:
            if force:
                email_owner.email = f"{email_owner.username.lower()}_old@mislrc.com"
                email_owner.save()
                Usuario.objects.filter(nombre__iexact=email_owner.username).update(
                    correo=f"{email_owner.username.lower()}_old@mislrc.com"
                )
                self.stdout.write(self.style.WARNING(
                    f'Aviso: El correo "{email}" fue transferido desde "{email_owner.username}" hacia "{username}".'
                ))
            else:
                self.stdout.write(self.style.ERROR(
                    f'El correo "{email}" ya pertenece al usuario "{email_owner.username}".\n'
                    f'Opciones:\n'
                    f'  1. Promover directamente a ese usuario:\n'
                    f'     python manage.py crear_admin --username {email_owner.username} --email {email} --password <tu_clave>\n'
                    f'  2. O agregar --force para quitárselo y asignárselo a "{username}":\n'
                    f'     python manage.py crear_admin --username {username} --email {email} --password <tu_clave> --force'
                ))
                return

        user = User.objects.filter(username__iexact=username).first()
        if user:
            user.email = email
            user.is_staff = True
            user.is_superuser = True
            if password:
                user.set_password(password)
            user.save()
            self.stdout.write(self.style.SUCCESS(
                f'El usuario existente "{user.username}" fue promovido a Administrador con éxito.'
            ))
        else:
            user = User.objects.create_superuser(
                username=username,
                email=email,
                password=password
            )
            self.stdout.write(self.style.SUCCESS(
                f'El usuario administrador "{username}" fue creado con éxito.'
            ))

        # Sincronizar en Usuario
        Usuario.objects.update_or_create(
            nombre=user.username,
            defaults={
                'correo': email,
                'contraseña': password
            }
        )
        self.stdout.write(self.style.SUCCESS(
            f'¡Listo! Usuario: {user.username} | Correo: {email} | Contraseña web: {password}'
        ))
