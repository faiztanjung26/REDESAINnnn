from datetime import date, time, timedelta

import pytest

from models import db, EmployeeLeave, Shift, Site, SystemSetting, User, UserShift

SENIN = date(2027, 2, 1)
# Jadwal per hari sebelum cuti. None berarti hari itu tanpa jadwal.
KASUS = {
    'shift sama': (['Pagi'], ['Pagi']),
    'shift beda': (['Pagi'], ['Siang']),
    'sedang libur': (['Pagi'], ['Libur']),
    'tanpa jadwal': (['Pagi'], [None]),
    'karyawan tanpa jadwal': ([None], ['Pagi']),
    'beberapa hari campuran': (['Pagi', 'Libur', None, 'Siang'], ['Libur', 'Pagi', 'Siang', None]),
}


def siapkan(app, client, karyawan, pengganti):
    with app.app_context():
        site = Site(name='Site Test')
        db.session.add(site)
        db.session.commit()
        orang = [User(nrp=n, name=n, role=r, site_id=site.id, is_approved=True)
                 for n, r in (('adm', 'Admin'), ('cuti', 'Technician'), ('ganti', 'Technician'))]
        for u in orang:
            u.set_password('pass123')
        shift = {n: Shift(site_id=site.id, name=n, start_time=time(a), end_time=time(b), is_off_day=n == 'Libur')
                 for n, a, b in (('Pagi', 7, 15), ('Siang', 15, 23), ('Libur', 0, 0))}
        db.session.add_all(orang + list(shift.values()))
        db.session.commit()
        for u, jadwal in ((orang[1], karyawan), (orang[2], pengganti)):
            for i, nama in enumerate(jadwal):
                if nama:
                    db.session.add(UserShift(user_id=u.id, shift_id=shift[nama].id, date=SENIN + timedelta(days=i)))
        db.session.commit()
        ids = site.id, orang[1].id, orang[2].id
        with client.session_transaction() as sess:
            sess['_user_id'] = str(orang[0].id)
    return ids


def jadwal(app):
    with app.app_context():
        return sorted((u.user_id, u.date.isoformat(), u.shift.name) for u in UserShift.query)


@pytest.mark.parametrize('menyusul', [False, True], ids=['pengganti langsung', 'pengganti menyusul'])
@pytest.mark.parametrize('pindah', [False, True], ids=['rangkap', 'pindah shift'])
@pytest.mark.parametrize('kasus', KASUS)
def test_batal_cuti_mengembalikan_jadwal(app, client, kasus, pindah, menyusul):
    karyawan, pengganti = KASUS[kasus]
    site_id, cuti_id, ganti_id = siapkan(app, client, karyawan, pengganti)
    awal = jadwal(app)

    res = client.post(f'/api/leaves/{site_id}', json={
        'user_id': cuti_id,
        'start_date': SENIN.isoformat(),
        'end_date': (SENIN + timedelta(days=len(karyawan) - 1)).isoformat(),
        'needs_replacement': True,
        'replacement_user_id': None if menyusul else ganti_id,
        'is_shift_swap': pindah,
    }).get_json()
    assert res['success'], res
    if menyusul:
        r = client.post(f'/api/leaves/{site_id}/assign_replacement', json={
            'leave_id': res['id'], 'replacement_user_id': ganti_id, 'is_shift_swap': pindah}).get_json()
        assert r['success'], r
    saat_cuti = jadwal(app)
    for i in range(len(karyawan)):
        hari = (SENIN + timedelta(days=i)).isoformat()
        assert (cuti_id, hari, 'Cuti') in saat_cuti
        assert any(u == ganti_id and h == hari and s != 'Libur' for u, h, s in saat_cuti)

    r = client.delete(f"/api/leaves/{site_id}/{res['id']}").get_json()
    assert r['success'], r
    assert jadwal(app) == awal
    with app.app_context():
        assert EmployeeLeave.query.count() == 0
        assert SystemSetting.query.filter(SystemSetting.setting_key.like('CUTI_%')).count() == 0


def test_batal_cuti_menghormati_perubahan_manual(app, client):
    """Shift pengganti yang diubah admin sesudah cuti dibuat tidak ikut ditimpa."""
    site_id, cuti_id, ganti_id = siapkan(app, client, ['Pagi'], ['Libur'])
    res = client.post(f'/api/leaves/{site_id}', json={
        'user_id': cuti_id, 'start_date': SENIN.isoformat(), 'needs_replacement': True, 'replacement_user_id': ganti_id}).get_json()
    with app.app_context():
        UserShift.query.filter_by(user_id=ganti_id).one().shift_id = Shift.query.filter_by(name='Siang').one().id
        db.session.commit()
    client.delete(f"/api/leaves/{site_id}/{res['id']}")
    assert (ganti_id, SENIN.isoformat(), 'Siang') in jadwal(app)


@pytest.mark.parametrize('pengganti', ['Pagi', 'Siang', 'Libur', None])
def test_batal_cuti_lama_tanpa_catatan(app, client, pengganti):
    """Cuti yang dibuat sebelum ada catatan per hari tetap pulih untuk cuti satu hari."""
    site_id, cuti_id, ganti_id = siapkan(app, client, ['Pagi'], [pengganti])
    awal = jadwal(app)
    res = client.post(f'/api/leaves/{site_id}', json={
        'user_id': cuti_id, 'start_date': SENIN.isoformat(), 'needs_replacement': True, 'replacement_user_id': ganti_id}).get_json()
    with app.app_context():
        SystemSetting.query.filter(SystemSetting.setting_key.like('CUTI_%')).delete(synchronize_session=False)
        db.session.commit()
    client.delete(f"/api/leaves/{site_id}/{res['id']}")
    assert jadwal(app) == awal
