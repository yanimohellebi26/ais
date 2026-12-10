import os
import pytest
from unittest.mock import patch, MagicMock
from datetime import date

from etl.extract.AISDownloader import AISDownloader


# -------------------------------
# Fixtures
# -------------------------------
@pytest.fixture
def temp_download_folder(tmp_path):
    """Dossier temporaire pour simuler les téléchargements"""
    folder = tmp_path / "data/downloads"
    folder.mkdir(parents=True, exist_ok=True)
    return str(folder)


# -------------------------------
# Statics
# -------------------------------
def test_construct_file_name():
    # 2015-2024 years
    assert AISDownloader._construct_file_name(2024, date(2024, 1, 13)) == "AIS_2024_01_13.zip"
    # > 2025
    assert AISDownloader._construct_file_name(2025, date(2025, 5, 7)) == "ais-2025-05-07.csv.zst"
    # Invalid
    with pytest.raises(ValueError):
        AISDownloader._construct_file_name(2010, date(2010, 1, 1))


def test_get_index_url():
    downloader = AISDownloader(download_folder="tests/data/downloads")
    assert downloader._get_index_url(2024) == f"{downloader.base_url}/2024/index.html"


# -------------------------------
# Mock requests index
# -------------------------------
@patch("etl.extract.AISDownloader.requests.get")
def test_list_files_from_index(mock_get):
    mock_response = MagicMock()
    mock_response.text = '<a href="AIS_2024_01_13.zip">file</a><a href="AIS_2024_01_14.zip">file</a>'
    mock_response.raise_for_status = MagicMock()
    mock_get.return_value = mock_response

    downloader = AISDownloader(download_folder="tests/data/downloads")
    files = downloader._list_files_from_index(2024)
    assert "AIS_2024_01_13.zip" in files
    assert "AIS_2024_01_14.zip" in files


@patch("etl.extract.AISDownloader.requests.get")
@patch("zipfile.ZipFile")
def test_get_file(mock_zip, mock_get, temp_download_folder):
    # Mock http RESPONSE
    mock_response = MagicMock()
    mock_response.content = b"fake zip content"
    mock_response.raise_for_status = MagicMock()
    mock_get.return_value = mock_response

    # Mock unzip : écrit un CSV au format NOAA, dont get_file normalise ensuite l'en-tête
    noaa_header = ("MMSI,BaseDateTime,LAT,LON,SOG,COG,Heading,VesselName,IMO,CallSign,"
                   "VesselType,Status,Length,Width,Draft,Cargo,TransceiverClass")

    def fake_extractall(folder):
        with open(os.path.join(folder, "AIS_2024_01_13.csv"), "w", encoding="utf-8") as f:
            f.write(noaa_header + "\n")
            f.write("367000001,2024-01-13T00:00:01,29.9,-90.1,0.1,180.0,511,SHIP,,,"
                    "70,0,100,20,5,70,A\n")

    mock_zip.return_value.__enter__.return_value.extractall = MagicMock(side_effect=fake_extractall)

    downloader = AISDownloader(download_folder=temp_download_folder)

    # Forcer files list
    with patch.object(AISDownloader, "_list_files_from_index", return_value=["AIS_2024_01_13.zip"]):
        csv_path = downloader.get_file(2024, 1, 13)

    # Convention du projet (cf. cli/commands/clean.py) : AIS_AAAA_MM_JJ.CSV
    assert os.path.basename(csv_path) == "AIS_2024_01_13.CSV"
    with open(csv_path, encoding="utf-8") as f:
        # En-tête renommé, ordre d'origine conservé
        expected = [AISDownloader.COLUMN_MAPPING[c] for c in noaa_header.split(",")]
        assert f.readline().strip().split(",") == expected
        # La première ligne de données doit rester intacte après normalisation de l'en-tête
        assert f.readline().startswith("367000001,2024-01-13T00:00:01,")

    # Deuxième appel : le fichier normalisé est retrouvé, aucun nouveau téléchargement
    mock_get.reset_mock()
    assert downloader.get_file(2024, 1, 13) == csv_path
    mock_get.assert_not_called()


@patch("etl.extract.AISDownloader.requests.get")
def test_get_file_list(mock_get):
    mock_response = MagicMock()
    mock_response.text = '<a href="AIS_2024_01_13.zip">file</a><a href="AIS_2024_01_14.zip">file</a>'
    mock_response.raise_for_status = MagicMock()
    mock_get.return_value = mock_response

    downloader = AISDownloader(download_folder="tests/data/downloads")
    files = downloader.get_file_list(2024)
    assert "AIS_2024_01_13.zip" in files
    assert "AIS_2024_01_14.zip" in files

    files_feb = downloader.get_file_list(2024, month=1)
    assert all("_01_" in f for f in files_feb)
