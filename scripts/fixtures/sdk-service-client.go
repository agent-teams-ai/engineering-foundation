package main

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"time"

	"connectrpc.com/connect"
	identityv1 "github.com/agent-teams-ai/identity/packages/contracts/gen/go/identity/v1"
	"github.com/agent-teams-ai/identity/packages/contracts/gen/go/identity/v1/identityv1connect"
)

func main() {
	if len(os.Args) != 2 {
		panic("Pass the loopback service URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	client := identityv1connect.NewIdentityServiceClient(&http.Client{Timeout: 5 * time.Second}, os.Args[1])
	_, err := client.GetSelfStatus(ctx, connect.NewRequest(&identityv1.GetSelfStatusRequest{}))
	if connect.CodeOf(err) != connect.CodeUnauthenticated {
		panic(fmt.Sprintf("expected typed unauthenticated refusal, got %v", err))
	}
	request := connect.NewRequest(&identityv1.GetSelfStatusRequest{})
	request.Header().Set("Authorization", "Bearer sdk-fixture")
	response, err := client.GetSelfStatus(ctx, request)
	if err != nil {
		panic(err)
	}
	status := response.Msg.GetStatus()
	if status == nil || status.GetAccountRevision() != uint64(9007199254740993) ||
		status.GetEligibility() != identityv1.AccountEligibility_ACCOUNT_ELIGIBILITY_ACTIVE ||
		status.GetObservedAt() != nil {
		panic("generated Go client lost uint64 precision, enum or absence")
	}
	fmt.Println("Go SDK service success and typed refusal passed.")
}
