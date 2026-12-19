<?php
/**
 * Plugin Name: SupplierSync stock endpoint
 * Description: Version-aware stock delivery for one SupplierSync tenant.
 * Author: Marsel Otska
 * Version: 1.0.0
 */
defined('ABSPATH') || exit;
add_action('rest_api_init', function () {
    register_rest_route('suppliersync/v1', '/stock', [
        'methods' => 'PUT',
        'permission_callback' => function () {
            return current_user_can('manage_woocommerce') && current_user_can('edit_products');
        },
        'callback' => 'suppliersync_apply_batch',
    ]);
});

function suppliersync_apply_batch($request) {
    global $wpdb;
    $rows = $request->get_json_params();
    if (!defined('SUPPLIERSYNC_TENANT') || !function_exists('wc_get_product_id_by_sku')) {
        return new WP_Error('setup', 'Configure WooCommerce and the tenant.', ['status' => 503]);
    }
    if (!is_array($rows) || !$rows || count($rows) > 250) {
        return new WP_Error('batch', 'Invalid batch.', ['status' => 400]);
    }
    foreach ($rows as $row) {
        if (($row['Tenant'] ?? null) !== SUPPLIERSYNC_TENANT || !is_string($row['Sku'] ?? null)
            || !is_int($row['Quantity'] ?? null) || $row['Quantity'] < 0
            || !is_int($row['Version'] ?? null) || $row['Version'] < 1) {
            return new WP_Error('record', 'Invalid stock record.', ['status' => 400]);
        }
        $id = wc_get_product_id_by_sku($row['Sku']);
        if (!$id) return new WP_Error('sku', 'Unknown SKU.', ['status' => 422]);
        $lock = 'ss_' . get_current_blog_id() . '_' . $id;
        if ((int)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 5)', $lock)) !== 1) {
            return new WP_Error('busy', 'Stock update in progress.', ['status' => 503]);
        }
        try {
            $current = $wpdb->get_var($wpdb->prepare(
                "SELECT meta_value FROM {$wpdb->postmeta} WHERE post_id=%d AND meta_key='_suppliersync_version' LIMIT 1", $id
            ));
            if ($wpdb->last_error) throw new RuntimeException();
            if ((int)$current >= $row['Version']) continue;
            clean_post_cache($id);
            $product = wc_get_product($id);
            if (!$product || !$product->managing_stock() || $product->get_stock_managed_by_id() != $id) {
                return new WP_Error('stock', 'Enable independent stock management for this SKU.', ['status' => 422]);
            }
            $wpdb->query('START TRANSACTION');
            $quantity = wc_update_product_stock($product, $row['Quantity'], 'set');
            if (!is_numeric($quantity) || (int)$quantity !== $row['Quantity']
                || !update_post_meta($id, '_suppliersync_version', $row['Version'])) throw new RuntimeException();
            if ($wpdb->query('COMMIT') === false) throw new RuntimeException();
        } catch (Throwable $error) {
            $wpdb->query('ROLLBACK');
            clean_post_cache($id);
            return new WP_Error('write', 'Stock write failed.', ['status' => 503]);
        } finally {
            $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock));
        }
    }
    return ['accepted' => true];
}
