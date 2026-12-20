"""Invoked only with manage.py shell in an empty, disposable NetBox stack."""
import os
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from core.models import ObjectType
from dcim.models import Cable, Device, DeviceRole, DeviceType, Interface, Manufacturer, Site
from extras.models import CustomField, Tag
from users.models import ObjectPermission, Token


def seed():
    if os.environ.get('RG_LAB_ONLY') != 'routeguard-disposable' or Site.objects.exists() or Device.objects.exists():
        raise RuntimeError('Seed requires an empty RouteGuard lab.')
    tag = Tag.objects.create(name='RouteGuard lab', slug='rg-lab')
    for name, kind in [('routeguard_srlg_ids', 'json'), ('routeguard_physical_verified_at', 'text')]:
        field = CustomField.objects.create(name=name, type=kind)
        field.object_types.add(ObjectType.objects.get_for_model(Cable))

    maker = Manufacturer.objects.create(name='Lab Networks', slug='lab-networks')
    model = DeviceType.objects.create(manufacturer=maker, model='Lab 10G', slug='lab-10g')
    role = DeviceRole.objects.create(name='Lab router', slug='lab-router', color='117766')
    nodes = []
    for name in ['Ankara', 'Relay-A', 'Relay-B', 'Relay-C', 'Istanbul']:
        site = Site.objects.create(name=name, slug=name.lower(), status='active')
        device = Device.objects.create(name=name, device_type=model, role=role, site=site, status='active')
        device.tags.add(tag)
        nodes.append(device)

    for index, letter in enumerate('ABC', 1):
        for end, (left, right) in enumerate([(0, index), (index, 4)], 1):
            ports = []
            for node in [left, right]:
                port = Interface.objects.create(device=nodes[node], name=f'xe-{letter}-{end}',
                                                type='10gbase-x-sfpp', enabled=True)
                port.tags.add(tag)
                ports.append(port)
            cable = Cable.objects.create(label=f'{letter}{end}', status='connected', type='smf',
                                         a_terminations=[ports[0]], b_terminations=[ports[1]])
            cable.tags.add(tag)
            # The lab clock attests synthetic records only. Never stamp a customer inventory.
            Cable.objects.filter(pk=cable.pk).update(custom_field_data={
                'routeguard_srlg_ids': [letter],
                'routeguard_physical_verified_at': timezone.now().isoformat()
            })

    viewer = get_user_model().objects.create_user(username='rg-reader', password=None)
    permission = ObjectPermission.objects.create(name='Read lab inventory', actions=['view'])
    for model_class in (Device, Interface, Cable, Tag, Site, DeviceRole, DeviceType, Manufacturer):
        permission.object_types.add(ObjectType.objects.get_for_model(model_class))
    viewer.object_permissions.add(permission)
    token = Token.objects.create(user=viewer, version=2, write_enabled=False,
                                 expires=timezone.now() + timedelta(minutes=15))
    return f'nbt_{token.key}.{token.token}'


with transaction.atomic():
    credential = seed()
print('RG_TOKEN=' + credential)
