// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title DuopayEscrow
/// @notice Fixed-price, USDC-only escrow marketplace without privileged accounts or fees.
/// @dev Intended for Arc Testnet's ERC-20 view of native USDC (6 decimals).
///      Supply the canonical USDC address at construction. Native-value payments are not accepted.
///      Failed payouts become credits; a blocked recipient can retry after its restriction is lifted.
contract DuopayEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status { None, Funded, Delivered, Disputed, Released, Refunded, Resolved }

    struct Listing {
        address seller;
        address arbiter;
        uint96 price;
        bool active;
        string title;
        string description;
    }

    struct Order {
        uint256 listingId;
        address buyer;
        address seller;
        address arbiter;
        uint96 amount;
        Status status;
        uint40 fundedAt;
        uint40 deliveredAt;
        uint40 disputedAt;
    }

    /// @notice The sole payment token; all amounts use its 6-decimal base units.
    IERC20 public immutable usdc;
    /// @notice Time after funding at which an undelivered order can be reclaimed.
    uint256 public constant DELIVERY_WINDOW = 14 days;
    /// @notice Time after delivery during which the buyer can dispute.
    uint256 public constant REVIEW_WINDOW = 3 days;
    /// @notice Time after a dispute at which anyone can trigger a full buyer refund.
    uint256 public constant ARBITER_WINDOW = 30 days;

    /// @notice Number of listings created; listing IDs start at 1.
    uint256 public listingCount;
    /// @notice Number of orders funded; order IDs start at 1.
    uint256 public orderCount;
    /// @notice Failed payouts owed to each recipient, in USDC base units.
    mapping(address => uint256) public credit;

    mapping(uint256 => Listing) private _listings;
    mapping(uint256 => Order) private _orders;

    error ZeroAddress();
    error InvalidPrice();
    error InvalidTitleLength();
    error InvalidDescriptionLength();
    error InvalidArbiter();
    error ListingNotFound(uint256 id);
    error OrderNotFound(uint256 id);
    error ListingInactive(uint256 id);
    error Unauthorized();
    error InvalidBuyer();
    error InvalidStatus(Status current);
    error DeadlineNotReached(uint256 deadline);
    error ReviewWindowClosed();
    error DeliveryWindowClosed();
    error NoArbiter();
    error InvalidSplit();
    error NoCredit();

    event ListingCreated(
        uint256 indexed listingId, address indexed seller, address indexed arbiter,
        uint96 price, string title, string description
    );
    event ListingActiveChanged(uint256 indexed listingId, address indexed seller, bool active);
    event OrderFunded(
        uint256 indexed orderId, uint256 indexed listingId, address indexed buyer,
        address seller, address arbiter, uint96 amount, uint40 fundedAt
    );
    event OrderDelivered(uint256 indexed orderId, address indexed seller, uint40 deliveredAt);
    event OrderReleased(uint256 indexed orderId, address indexed buyer, address indexed seller, uint96 amount);
    event OrderRefunded(uint256 indexed orderId, address indexed buyer, address indexed seller, uint96 amount);
    event OrderDisputed(uint256 indexed orderId, address indexed buyer, address indexed arbiter, uint40 disputedAt);
    event OrderResolved(
        uint256 indexed orderId, address indexed buyer, address indexed seller,
        address arbiter, uint96 toSeller, uint96 toBuyer
    );
    event CreditAdded(address indexed recipient, uint256 amount);
    event CreditClaimed(address indexed recipient, uint256 amount);

    /// @param usdc_ Canonical ERC-20 USDC token address on the target network.
    constructor(IERC20 usdc_) {
        if (address(usdc_) == address(0)) revert ZeroAddress();
        usdc = usdc_;
    }

    /// @notice Create an active listing with a fixed price and a mandatory arbiter who settles disputes.
    /// @return id The newly created listing ID.
    function createListing(string calldata title, string calldata description, uint96 price, address arbiter)
        external nonReentrant returns (uint256 id)
    {
        if (price == 0) revert InvalidPrice();
        if (bytes(title).length == 0 || bytes(title).length > 80) revert InvalidTitleLength();
        if (bytes(description).length > 400) revert InvalidDescriptionLength();
        // A mandatory arbiter guarantees every buyer a dispute path against a false delivery claim.
        if (arbiter == address(0) || arbiter == msg.sender) revert InvalidArbiter();

        id = ++listingCount;
        _listings[id] = Listing(msg.sender, arbiter, price, true, title, description);
        emit ListingCreated(id, msg.sender, arbiter, price, title, description);
    }

    /// @notice Enable or disable your listing without affecting existing orders.
    function setListingActive(uint256 id, bool active) external nonReentrant {
        Listing storage listing = _listing(id);
        if (msg.sender != listing.seller) revert Unauthorized();
        listing.active = active;
        emit ListingActiveChanged(id, msg.sender, active);
    }

    /// @notice Fund an order using a previously approved USDC allowance.
    /// @return orderId The newly funded order ID.
    function buy(uint256 listingId) external nonReentrant returns (uint256 orderId) {
        Listing storage listing = _listing(listingId);
        if (!listing.active) revert ListingInactive(listingId);
        if (msg.sender == listing.seller || msg.sender == listing.arbiter) revert InvalidBuyer();

        orderId = ++orderCount;
        Order storage order = _orders[orderId];
        order.listingId = listingId;
        order.buyer = msg.sender;
        order.seller = listing.seller;
        order.arbiter = listing.arbiter;
        order.amount = listing.price;
        order.status = Status.Funded;
        order.fundedAt = uint40(block.timestamp);
        emit OrderFunded(
            orderId, listingId, order.buyer, order.seller, order.arbiter, order.amount, order.fundedAt
        );
        usdc.safeTransferFrom(msg.sender, address(this), uint256(order.amount));
    }

    /// @notice Mark your funded order delivered and start the buyer's review window.
    function markDelivered(uint256 orderId) external nonReentrant {
        Order storage order = _order(orderId);
        if (msg.sender != order.seller) revert Unauthorized();
        if (order.status != Status.Funded) revert InvalidStatus(order.status);
        // Delivery and the buyer's reclaim right must never overlap.
        if (block.timestamp >= uint256(order.fundedAt) + DELIVERY_WINDOW) revert DeliveryWindowClosed();
        order.status = Status.Delivered;
        order.deliveredAt = uint40(block.timestamp);
        emit OrderDelivered(orderId, order.seller, order.deliveredAt);
    }

    /// @notice Accept your funded or delivered order and release payment to its seller.
    function release(uint256 orderId) external nonReentrant {
        Order storage order = _order(orderId);
        if (msg.sender != order.buyer) revert Unauthorized();
        if (order.status != Status.Funded && order.status != Status.Delivered) revert InvalidStatus(order.status);
        _release(orderId, order);
    }

    /// @notice Release a delivered order once its undisputed review window has elapsed.
    function claimAfterReview(uint256 orderId) external nonReentrant {
        Order storage order = _order(orderId);
        if (order.status != Status.Delivered) revert InvalidStatus(order.status);
        uint256 deadline = uint256(order.deliveredAt) + REVIEW_WINDOW;
        if (block.timestamp < deadline) revert DeadlineNotReached(deadline);
        _release(orderId, order);
    }

    /// @notice Refund your buyer while an order is funded, delivered, or disputed.
    function refund(uint256 orderId) external nonReentrant {
        Order storage order = _order(orderId);
        if (msg.sender != order.seller) revert Unauthorized();
        if (order.status != Status.Funded && order.status != Status.Delivered && order.status != Status.Disputed) {
            revert InvalidStatus(order.status);
        }
        _refund(orderId, order);
    }

    /// @notice Reclaim your funded order after the delivery deadline if it is still undelivered.
    function reclaimUndelivered(uint256 orderId) external nonReentrant {
        Order storage order = _order(orderId);
        if (msg.sender != order.buyer) revert Unauthorized();
        if (order.status != Status.Funded) revert InvalidStatus(order.status);
        uint256 deadline = uint256(order.fundedAt) + DELIVERY_WINDOW;
        if (block.timestamp < deadline) revert DeadlineNotReached(deadline);
        _refund(orderId, order);
    }

    /// @notice Dispute your delivered order before review expires, if it has an arbiter.
    function dispute(uint256 orderId) external nonReentrant {
        Order storage order = _order(orderId);
        if (msg.sender != order.buyer) revert Unauthorized();
        if (order.status != Status.Delivered) revert InvalidStatus(order.status);
        if (order.arbiter == address(0)) revert NoArbiter();
        if (block.timestamp >= uint256(order.deliveredAt) + REVIEW_WINDOW) revert ReviewWindowClosed();
        order.status = Status.Disputed;
        order.disputedAt = uint40(block.timestamp);
        emit OrderDisputed(orderId, order.buyer, order.arbiter, order.disputedAt);
    }

    /// @notice As the snapshotted arbiter, split a disputed order between seller and buyer.
    /// @param toSeller Seller's portion in USDC base units; the buyer receives the remainder.
    function resolve(uint256 orderId, uint96 toSeller) external nonReentrant {
        Order storage order = _order(orderId);
        if (msg.sender != order.arbiter) revert Unauthorized();
        if (order.status != Status.Disputed) revert InvalidStatus(order.status);
        if (toSeller > order.amount) revert InvalidSplit();
        uint256 toBuyer = uint256(order.amount) - uint256(toSeller);
        order.status = Status.Resolved;
        emit OrderResolved(orderId, order.buyer, order.seller, order.arbiter, toSeller, uint96(toBuyer));
        _payout(order.seller, uint256(toSeller));
        _payout(order.buyer, toBuyer);
    }

    /// @notice Refund the buyer once a dispute has remained unresolved for the arbiter window.
    function resolveExpired(uint256 orderId) external nonReentrant {
        Order storage order = _order(orderId);
        if (order.status != Status.Disputed) revert InvalidStatus(order.status);
        uint256 deadline = uint256(order.disputedAt) + ARBITER_WINDOW;
        if (block.timestamp < deadline) revert DeadlineNotReached(deadline);
        _refund(orderId, order);
    }

    /// @notice Retry withdrawing all your credit; a failed transfer restores the full credit.
    /// @dev CreditClaimed is emitted only if USDC reports a successful transfer.
    function claimCredit() external nonReentrant {
        uint256 amount = credit[msg.sender];
        if (amount == 0) revert NoCredit();
        delete credit[msg.sender];
        if (_payout(msg.sender, amount)) emit CreditClaimed(msg.sender, amount);
    }

    /// @notice Return a listing; revert if its ID does not exist.
    function getListing(uint256 id) external view returns (Listing memory) {
        return _listing(id);
    }

    /// @notice Return an order, including its snapshotted terms; revert if its ID does not exist.
    function getOrder(uint256 id) external view returns (Order memory) {
        return _order(id);
    }

    function _listing(uint256 id) private view returns (Listing storage listing) {
        listing = _listings[id];
        if (listing.seller == address(0)) revert ListingNotFound(id);
    }

    function _order(uint256 id) private view returns (Order storage order) {
        order = _orders[id];
        if (order.status == Status.None) revert OrderNotFound(id);
    }

    function _release(uint256 orderId, Order storage order) private {
        order.status = Status.Released;
        emit OrderReleased(orderId, order.buyer, order.seller, order.amount);
        _payout(order.seller, uint256(order.amount));
    }

    function _refund(uint256 orderId, Order storage order) private {
        order.status = Status.Refunded;
        emit OrderRefunded(orderId, order.buyer, order.seller, order.amount);
        _payout(order.buyer, uint256(order.amount));
    }

    /// @dev Callers finalize the order or clear claimed credit before this interaction.
    ///      USDC returns a bool; a revert or false result preserves the recipient's entitlement as credit.
    function _payout(address recipient, uint256 amount) private returns (bool paid) {
        if (amount == 0) return true;
        try usdc.transfer(recipient, amount) returns (bool success) {
            paid = success;
        } catch {
            paid = false;
        }
        if (!paid) {
            credit[recipient] += amount;
            emit CreditAdded(recipient, amount);
        }
    }
}
