import 'package:flutter/material.dart';
import '../core/constants/app_brand.dart';

/// App mark from IconKitchen / Play Store asset.
class FourVisionMark extends StatelessWidget {
  final double size;

  const FourVisionMark({
    super.key,
    this.size = 42,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Image.asset(
        size >= 40 ? AppBrand.markHdAsset : AppBrand.markAsset,
        width: size,
        height: size,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.high,
        errorBuilder: (_, __, ___) => Image.asset(
          AppBrand.appIconAsset,
          width: size,
          height: size,
          fit: BoxFit.contain,
        ),
      ),
    );
  }
}
