"""Real raster OCR smoke test for the minimal, archive-free native build."""
from PIL import Image, ImageDraw, ImageFont

from app.infrastructure.extractors.image_ocr_extractor import ImageOcrExtractor


def test_native_ocr_preserves_raster_support(tmp_path):
    target = tmp_path / "synthetic.png"
    # The bundled bitmap font, enlarged: the service does not need FreeType.
    image = Image.new("L", (130, 26), 255)
    ImageDraw.Draw(image).text((10, 7), "CONTRATO 97 DIAS", fill=0, font=ImageFont.load_default_imagefont())
    image.resize((1040, 208), Image.Resampling.LANCZOS).convert("RGB").save(target)
    assert "97" in ImageOcrExtractor().extract(str(target))
