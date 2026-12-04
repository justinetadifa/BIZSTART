<?php
declare(strict_types=1);

spl_autoload_register(static function (string $class): void {
    if (str_starts_with($class, 'App\\')) {
        $relative = substr($class, 4);
        $file = __DIR__ . '/' . str_replace('\\', '/', $relative) . '.php';
        if (is_file($file)) {
            require_once $file;
        }
    }
});

require_once __DIR__ . '/Support/security.php';
sfc_enforce_transport_security();
require_once __DIR__ . '/Support/helpers.php';
require_once __DIR__ . '/Support/SimpleCache.php';
require_once __DIR__ . '/Support/SurroundingsRadar.php';
require_once __DIR__ . '/Support/ExternalServices.php';
require_once __DIR__ . '/Core/Database.php';
require_once __DIR__ . '/Core/SchemaManager.php';
require_once __DIR__ . '/Core/ClupSchemaManager.php';
require_once __DIR__ . '/Core/V2SchemaManager.php';
require_once __DIR__ . '/Support/JsonData.php';
require_once __DIR__ . '/Support/PropertyCatalog.php';
require_once __DIR__ . '/Support/ZoningRulesEngine.php';
require_once __DIR__ . '/Support/RiskConstraintsEngine.php';
require_once __DIR__ . '/Support/PropertyAssessmentService.php';
require_once __DIR__ . '/Support/PropertyAssessment.php';
require_once __DIR__ . '/Support/AutoSeeder.php';
require_once __DIR__ . '/Support/AdminAccountSetup.php';
require_once __DIR__ . '/Support/GoogleEarthService.php';
require_once __DIR__ . '/Support/DecisionEngineService.php';
require_once __DIR__ . '/Support/ClupComplianceService.php';
require_once __DIR__ . '/Support/PropertyCommandCenterService.php';
require_once __DIR__ . '/Repositories/AuditLogRepository.php';
require_once __DIR__ . '/Repositories/ClupGovernanceRepository.php';
require_once __DIR__ . '/Repositories/PropertyRepository.php';
require_once __DIR__ . '/Repositories/MessageRepository.php';
require_once __DIR__ . '/Repositories/ScenarioRepository.php';
require_once __DIR__ . '/Repositories/SellerProfileRepository.php';
require_once __DIR__ . '/Repositories/BrokerMailRepository.php';
require_once __DIR__ . '/Support/BrokerMailer.php';
require_once __DIR__ . '/Support/BrokerEmailService.php';
require_once __DIR__ . '/Support/BrokerApplicationService.php';
require_once __DIR__ . '/Repositories/UserRepository.php';
require_once __DIR__ . '/Repositories/ShortlistRepository.php';
require_once __DIR__ . '/Repositories/VoteOptionRepository.php';
require_once __DIR__ . '/Repositories/ShowcaseRepository.php';
require_once __DIR__ . '/Repositories/DocumentRequestRepository.php';
require_once __DIR__ . '/Repositories/NotificationRepository.php';
require_once __DIR__ . '/Repositories/SpatialOverlayRepository.php';
require_once __DIR__ . '/Repositories/VisitLogRepository.php';
require_once __DIR__ . '/Support/NotificationEngine.php';
require_once __DIR__ . '/Support/BusinessMatchEngine.php';

use App\Core\Database;
use App\Core\SchemaManager;
use App\Core\ClupSchemaManager;
use App\Repositories\AuditLogRepository;
use App\Repositories\ClupGovernanceRepository;
use App\Repositories\MessageRepository;
use App\Repositories\DocumentRequestRepository;
use App\Repositories\NotificationRepository;
use App\Repositories\PropertyRepository;
use App\Repositories\ScenarioRepository;
use App\Repositories\SellerProfileRepository;
use App\Repositories\ShortlistRepository;
use App\Repositories\SpatialOverlayRepository;
use App\Repositories\ShowcaseRepository;
use App\Repositories\UserRepository;
use App\Repositories\VisitLogRepository;
use App\Repositories\VoteOptionRepository;
use App\Support\AutoSeeder;
use App\Support\AdminAccountSetup;
use App\Support\DecisionEngineService;
use App\Support\ClupComplianceService;
use App\Support\ExternalServices;
use App\Support\GoogleEarthService;
use App\Support\NotificationEngine;
use App\Support\PropertyCommandCenterService;

$config = require __DIR__ . '/config.php';
$database = new Database($config['db']);
$pdo = $database->pdo();

$autoMigrate = (bool) ($config['app']['auto_migrate'] ?? false);
$autoSeed = (bool) ($config['app']['auto_seed'] ?? false);

if ($autoMigrate) {
    \App\Core\SchemaMigrationRunner::run($pdo, 'application', [
        __DIR__ . '/Core/SchemaManager.php',
        __DIR__ . '/Core/BrokerSchemaManager.php',
        __DIR__ . '/Core/V2SchemaManager.php',
        __DIR__ . '/Core/ClupSchemaManager.php',
        __DIR__ . '/Support/ZoningRulesEngine.php',
    ], static function () use ($pdo): void {
        SchemaManager::ensure($pdo);
        ClupSchemaManager::ensure($pdo);
    });
    \App\Core\ZoningLandValueSchema::migrate($pdo);
}
if ($autoSeed) {
    AutoSeeder::seedIfNeeded($pdo);
}
$landValues = new \App\Support\ZoningLandValueService($pdo);
if ($autoMigrate || $autoSeed) {
    try {
        $landValues->ensureDefaultBirSchedule(false);
    } catch (Throwable $exception) {
        error_log('[LOCUS-SF BIR default schedule setup] ' . $exception->getMessage());
    }
}
\App\Support\PropertyAssessmentService::configureDatabase($pdo);
$privateAdminSettingsPath = __DIR__ . '/admin-access.local.php';
if (is_file($privateAdminSettingsPath)) {
    try {
        $privateAdminSettings = require $privateAdminSettingsPath;
        if (!is_array($privateAdminSettings)) {
            throw new RuntimeException('Private administrator settings must be an array.');
        }
        AdminAccountSetup::ensure($pdo, $privateAdminSettings);
    } catch (Throwable) {
        // Account conflicts or a missing schema must not interrupt public pages.
        // Never log the operator's configuration, password or password hash.
        error_log('Private administrator setup could not finish. Check app/admin-access.local.php and the existing users table.');
    }
}
$auditLogs = new AuditLogRepository($pdo);
$clupGovernance = new ClupGovernanceRepository($pdo, $auditLogs);
$users = new UserRepository($pdo);
$brokerDocuments = new \App\Support\BrokerDocuments();
$sellerProfiles = new SellerProfileRepository($pdo, $brokerDocuments);
$brokerMail = new \App\Repositories\BrokerMailRepository($pdo);
$brokerEmail = new \App\Support\BrokerEmailService($brokerMail, new \App\Support\BrokerMailer($config), $config);
$brokerApplications = new \App\Support\BrokerApplicationService($pdo, $sellerProfiles, $brokerDocuments, $brokerEmail);
$properties = new PropertyRepository($pdo, $auditLogs);
$messages = new MessageRepository($pdo, $auditLogs);
$documentRequests = new DocumentRequestRepository($pdo);
$scenarios = new ScenarioRepository($pdo);
$shortlists = new ShortlistRepository($pdo);
$votes = new VoteOptionRepository($pdo, $auditLogs);
$showcase = new ShowcaseRepository($pdo);
$notifications = new NotificationRepository($pdo);
$overlays = new SpatialOverlayRepository($pdo);
$visits = new VisitLogRepository($pdo);
$earth = new GoogleEarthService();
$external = new ExternalServices($config, \App\Support\JsonData::meta());
$decisionEngine = new DecisionEngineService();
$clup = new ClupComplianceService($clupGovernance);
$line = new NotificationEngine($pdo, $notifications);
if ($autoSeed) {
    $line->seedDemoNotificationsIfNeeded();
}
$commandCenter = new PropertyCommandCenterService(
    $properties,
    $votes,
    $messages,
    $documentRequests,
    $visits,
    $notifications,
    $auditLogs,
    $decisionEngine
);

return [
    'config' => $config,
    'pdo' => $pdo,
    'auditLogs' => $auditLogs,
    'clupGovernance' => $clupGovernance,
    'users' => $users,
    'sellerProfiles' => $sellerProfiles,
    'brokerDocuments' => $brokerDocuments,
    'brokerEmail' => $brokerEmail,
    'brokerApplications' => $brokerApplications,
    'properties' => $properties,
    'messages' => $messages,
    'documentRequests' => $documentRequests,
    'scenarios' => $scenarios,
    'shortlists' => $shortlists,
    'votes' => $votes,
    'showcase' => $showcase,
    'notifications' => $notifications,
    'line' => $line,
    'overlays' => $overlays,
    'visits' => $visits,
    'earth' => $earth,
    'external' => $external,
    'decisionEngine' => $decisionEngine,
    'clup' => $clup,
    'landValues' => $landValues,
    'commandCenter' => $commandCenter,
    'config' => $config,
];
