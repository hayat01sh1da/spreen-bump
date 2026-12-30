from spreen_bump.version_order import sort_key


def test_sort_key_orders_like_pep_440() -> None:
    ordered = ['1.0.dev1', '1.0a1', '1.0rc1', '1.0', '1.0.post1', '1.0.1',
               '1.2', '1.10']
    assert sorted(reversed(ordered), key=sort_key) == ordered
