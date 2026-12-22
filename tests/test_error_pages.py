import pytest
from flask import abort

from models import db

BROWSER = {'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'}
JUDUL = {403: 'Akses Ditolak', 404: 'Halaman Tidak Ditemukan', 500: 'Terjadi Kesalahan di Server'}


@pytest.fixture
def klien(app):
    app.config['PROPAGATE_EXCEPTIONS'] = False
    app.add_url_rule('/uji/403', 'uji403', lambda: abort(403))
    app.add_url_rule('/uji/500', 'uji500', lambda: 1 / 0)
    return app.test_client()


@pytest.mark.parametrize('kode', JUDUL)
def test_navigasi_browser_mendapat_halaman(klien, kode):
    res = klien.get(f'/uji/{kode}', headers=BROWSER)
    assert res.status_code == kode
    assert JUDUL[kode] in res.text and 'Portal Engineer' in res.text
    assert 'ZeroDivisionError' not in res.text


@pytest.mark.parametrize('kode', JUDUL)
@pytest.mark.parametrize('headers', [{'Accept': '*/*'}, {'Accept': 'application/json'}, {},
                                     {**BROWSER, 'X-Requested-With': 'XMLHttpRequest'}])
def test_skrip_dan_api_tetap_jawaban_bawaan(klien, kode, headers):
    res = klien.get(f'/uji/{kode}', headers=headers)
    assert res.status_code == kode
    assert 'Portal Engineer' not in res.text


def test_halaman_500_tampil_saat_database_mati(klien, monkeypatch):
    with klien.session_transaction() as sess:
        sess['_user_id'] = '1'

    def mati(*args, **kwargs):
        raise RuntimeError('database mati')
    monkeypatch.setattr(db.session, 'get', mati)
    res = klien.get('/', headers=BROWSER)
    assert res.status_code == 500
    assert JUDUL[500] in res.text
