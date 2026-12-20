"""Simulate the discovery that two cables share a physical dependency."""
import os
from django.db import transaction
from django.utils import timezone
from dcim.models import Cable

if os.environ.get('RG_LAB_ONLY') != 'routeguard-disposable':
    raise RuntimeError('Only for the disposable lab.')
with transaction.atomic():
    links = Cable.objects.filter(tags__slug='rg-lab', label__in=['A1', 'C1'])
    if links.count() != 2 or Cable.objects.count() != 6:
        raise RuntimeError('Unexpected lab topology.')
    stamp = timezone.now()
    links.update(last_updated=stamp, custom_field_data={
        'routeguard_srlg_ids': ['A', 'C'],
        'routeguard_physical_verified_at': stamp.isoformat()
    })
