import pytest
from PIL import Image, ImageMath


def test_integer_overflow_in_image_math_does_not_crash():
    # GHSA-rr9w-vmjp-9cg9: a vulnerable build ends the process with SIGFPE here.
    lowest, minus_one = Image.new("I", (1, 1), -(2**31)), Image.new("I", (1, 1), -1)
    for operation in (lambda args: args["a"] / args["b"], lambda args: args["a"] % args["b"]):
        assert ImageMath.lambda_eval(operation, a=lowest, b=minus_one).size == (1, 1)


@pytest.mark.parametrize("compression", ["raw", "tiff_lzw", "tiff_adobe_deflate", "group4", "jpeg"])
def test_scanned_tiff_compressions_stay_readable(tmp_path, compression):
    mode = "1" if compression == "group4" else "L"
    path = tmp_path / "scan.tiff"
    Image.new(mode, (16, 16), 255).save(path, compression=compression)
    with Image.open(path, formats=["TIFF"]) as image:
        assert image.convert("L").getextrema() == (255, 255)
